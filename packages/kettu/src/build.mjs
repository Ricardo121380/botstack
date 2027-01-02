// Deterministic Builder & Verifier for BotStack for Kettu Modular Plugins.
// Splices only the required pure-ES2022 engine sections into each plugin's readable sh.kettu/main.js,
// emits plugin.json + portable SKILL.md files, and verifies zero UI, zero bespoke MCP, and zero sandbox violations.

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ALL_MODULES, GITHUB_PREFIX, REPO_URL, VERSION } from './catalog.mjs'

const pkgRoot = fileURLToPath(new URL('../', import.meta.url))
const engineSource = readFileSync(new URL('./engine.mjs', import.meta.url), 'utf8')
const iconPngBuffer = readFileSync(new URL('../assets/icon.png', import.meta.url))

const KETTU_MAX_LINE_COLS = 60
const KETTU_MAX_README_CHARS = 4000
const KETTU_MAX_SETTING_UNIT_CHARS = 24
const KETTU_MAX_TAGS = 12
const KETTU_MAX_TAG_CHARS = 32
const KETTU_MAX_LOCALES = 12
const KETTU_ICON_MAX_BYTES = 524288
const KETTU_ICON_MIN_PX = 256
const KETTU_ICON_MAX_PX = 1024
const PNG_MAGIC = [137, 80, 78, 71, 13, 10, 26, 10]
const WIDE_CHAR_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\u2e80-\u2fdf\u3000-\u303f\u3190-\u31ff\uff01-\uff60\uffe0-\uffe6]/u
const CJK_SCRIPT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const NON_LATIN_WORD_RE =
  /(?:(?![\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])\p{L}\p{M}*){2}/u
const UNPRINTABLE_LINE_RE = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u
const KETTU_PLUGIN_NAME_RE = /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]{0,62}[a-z0-9])?$/
const KETTU_SETTING_KEY_RE = /^[a-z][a-zA-Z0-9_]{0,63}$/
const KETTU_LANGUAGE_TAG_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/
const KETTU_SETTING_TYPES = new Set([
  'boolean',
  'string',
  'text',
  'url',
  'secret',
  'number',
  'select',
  'multiselect',
  'folder',
  'file',
  'model',
  'agent',
  'color',
  'shortcut',
  'date',
])

/**
 * Computes Kettu Marketplace visual column width (CJK / fullwidth / emoji = 2 cols, ASCII = 1 col, ZWJ/VS = 0).
 * Matches Kettu's `listingTextWidth` in `src/shared/listing-locale.ts`.
 * @param {string} text
 * @returns {number}
 */
export function kettuVisualWidth(text) {
  let width = 0
  for (const ch of String(text).trim()) {
    const code = ch.codePointAt(0) ?? 0
    if (code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f)) continue
    width += WIDE_CHAR_RE.test(ch) ? 2 : 1
  }
  return width
}

/**
 * Checks whether `span` is an exact step multiple (matching Kettu's `checkNumber` tolerance + exact integer modulo).
 * @param {number} span
 * @param {number} step
 * @returns {boolean}
 */
function isStepAligned(span, step) {
  if (Number.isSafeInteger(span) && Number.isSafeInteger(step)) {
    return span % step === 0
  }
  const steps = span / step
  return Math.abs(steps - Math.round(steps)) <= 1e-6
}

/**
 * Validates a Kettu plugin PNG icon against Kettu Marketplace rules (square 256-1024 px PNG, <= 512 KB).
 * @param {Uint8Array} data
 * @param {string} [label]
 */
export function validateKettuIconPng(data, label = 'assets/icon.png') {
  if (!(data instanceof Uint8Array) || data.byteLength === 0) {
    throw new Error(`${label}: icon is empty`)
  }
  if (data.byteLength > KETTU_ICON_MAX_BYTES) {
    throw new Error(`${label}: icon exceeds ${KETTU_ICON_MAX_BYTES} bytes (${data.byteLength} B)`)
  }
  if (data.byteLength < 24 || !PNG_MAGIC.every((b, idx) => data[idx] === b)) {
    throw new Error(`${label}: icon is not a valid PNG image`)
  }
  const chunk = String.fromCharCode(data[12], data[13], data[14], data[15])
  if (chunk !== 'IHDR') {
    throw new Error(`${label}: missing PNG IHDR header`)
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const width = view.getUint32(16, false)
  const height = view.getUint32(20, false)
  if (width !== height) {
    throw new Error(`${label}: icon must be square (got ${width}x${height} px)`)
  }
  if (width < KETTU_ICON_MIN_PX || width > KETTU_ICON_MAX_PX) {
    throw new Error(
      `${label}: icon dimensions must be ${KETTU_ICON_MIN_PX}-${KETTU_ICON_MAX_PX} px (got ${width}x${height} px)`,
    )
  }
  return { width, height, bytes: data.byteLength }
}

/**
 * Validates Kettu `plugin.json` listing text widths (<= 60 visual columns) and `settings` invariants
 * (`type: "number"` `(default - min) % step === 0` and `(max - min) % step === 0`).
 * Shared by `build.mjs` and `fallbackLoadPlugin` to prevent Kettu `marketplace_check` regressions.
 * @param {Record<string, any>} manifest
 * @param {string} [label]
 * @param {{ checkListingWidths?: boolean }} [opts]
 */
export function validateKettuManifest(manifest, label = 'plugin.json', opts = {}) {
  if (!manifest || typeof manifest !== 'object') {
    throw new Error(`${label}: manifest must be a JSON object`)
  }
  const ext = manifest.extensions?.['sh.kettu']
  if (!ext || typeof ext !== 'object') {
    throw new Error(`${label}: missing extensions["sh.kettu"]`)
  }
  if (typeof manifest.name !== 'string' || !KETTU_PLUGIN_NAME_RE.test(manifest.name)) {
    throw new Error(
      `${label}: name (${JSON.stringify(manifest.name)}) must match Kettu PLUGIN_NAME slug format`,
    )
  }

  /**
   * Validates a string or language-keyed string map (as Kettu's `titled` / `unit` accepts).
   * @param {unknown} raw
   * @param {string} at
   * @param {number} maxLen
   * @param {boolean} requireNonEmpty
   */
  const checkTextOrLocalizedMap = (raw, at, maxLen, requireNonEmpty) => {
    if (typeof raw === 'string') {
      if ((requireNonEmpty && !raw.trim()) || raw.length > maxLen) {
        throw new Error(`${at} must be a${requireNonEmpty ? ' non-empty' : ''} string (<= ${maxLen} chars)`)
      }
      return
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`${at} must be a string or localized text object`)
    }
    const entries = Object.entries(raw)
    if (entries.length === 0) {
      throw new Error(`${at} localized text object must not be empty`)
    }
    let hasNonEmpty = false
    for (const [lang, val] of entries) {
      if (!KETTU_LANGUAGE_TAG_RE.test(lang)) {
        throw new Error(`${at}.${lang} is not a valid BCP 47 language tag`)
      }
      if (typeof val !== 'string' || val.length > maxLen || (requireNonEmpty && !val.trim())) {
        throw new Error(`${at}.${lang} must be a${requireNonEmpty ? ' non-empty' : ''} string (<= ${maxLen} chars)`)
      }
      if (val.trim()) hasNonEmpty = true
    }
    if (requireNonEmpty && !hasNonEmpty) {
      throw new Error(`${at} must include at least one non-empty localized text`)
    }
  }

  if (opts.checkListingWidths !== false) {
    /**
     * @param {unknown} val
     * @param {string} field
     * @param {boolean} [englishOnly]
     */
    const checkOneLine60 = (val, field, englishOnly = false) => {
      if (typeof val !== 'string' || !val.trim()) {
        throw new Error(`${label}: ${field} must be a non-empty string`)
      }
      if (/[\r\n]/.test(val) || UNPRINTABLE_LINE_RE.test(val)) {
        throw new Error(`${label}: ${field} must be a single line without control characters`)
      }
      const cols = kettuVisualWidth(val)
      if (cols > KETTU_MAX_LINE_COLS) {
        throw new Error(
          `${label}: ${field} exceeds Kettu ${KETTU_MAX_LINE_COLS}-column limit (${cols} cols: ${JSON.stringify(val)})`,
        )
      }
      if (englishOnly && (CJK_SCRIPT_RE.test(val) || NON_LATIN_WORD_RE.test(val))) {
        throw new Error(`${label}: ${field} must be Latin/English without CJK or other non-Latin words`)
      }
    }

    /**
     * @param {unknown} mapObj
     * @param {string} prefix
     */
    const checkLocaleMap = (mapObj, prefix) => {
      if (mapObj === undefined) return
      if (!mapObj || typeof mapObj !== 'object' || Array.isArray(mapObj)) {
        throw new Error(`${label}: ${prefix} must be an object`)
      }
      const entries = Object.entries(mapObj)
      if (entries.length > KETTU_MAX_LOCALES) {
        throw new Error(`${label}: ${prefix} exceeds ${KETTU_MAX_LOCALES} locales`)
      }
      for (const [lang, entry] of entries) {
        if (!KETTU_LANGUAGE_TAG_RE.test(lang)) {
          throw new Error(`${label}: ${prefix}.${lang} is not a valid BCP 47 language tag`)
        }
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new Error(`${label}: ${prefix}.${lang} must be an object`)
        }
        const isEn = lang === 'en' || lang.startsWith('en-')
        if (entry.title !== undefined) checkOneLine60(entry.title, `${prefix}.${lang}.title`, isEn)
        if (entry.name !== undefined) checkOneLine60(entry.name, `${prefix}.${lang}.name`, isEn)
        if (entry.description !== undefined) {
          checkOneLine60(entry.description, `${prefix}.${lang}.description`, isEn)
        }
      }
    }

    checkOneLine60(manifest.name, 'name', true)
    if (manifest.displayName !== undefined) {
      checkOneLine60(manifest.displayName, 'displayName', true)
    }
    checkOneLine60(manifest.description, 'description', true)
    if (/[.!?]\s|[。！？]/.test(manifest.description.trim())) {
      throw new Error(
        `${label}: description must be a single clause/sentence (Kettu truncates multi-sentence descriptions at ". ")`,
      )
    }

    checkLocaleMap(manifest.locales, 'locales')
    checkLocaleMap(manifest.i18n, 'i18n')
    checkLocaleMap(ext.locales, 'extensions["sh.kettu"].locales')

    for (const [lang, val] of Object.entries(ext.title ?? {})) {
      if (!KETTU_LANGUAGE_TAG_RE.test(lang)) {
        throw new Error(`${label}: extensions["sh.kettu"].title.${lang} is not a valid BCP 47 language tag`)
      }
      checkOneLine60(val, `extensions["sh.kettu"].title.${lang}`, lang === 'en' || lang.startsWith('en-'))
    }
    for (const [lang, val] of Object.entries(ext.description ?? {})) {
      if (!KETTU_LANGUAGE_TAG_RE.test(lang)) {
        throw new Error(
          `${label}: extensions["sh.kettu"].description.${lang} is not a valid BCP 47 language tag`,
        )
      }
      checkOneLine60(
        val,
        `extensions["sh.kettu"].description.${lang}`,
        lang === 'en' || lang.startsWith('en-'),
      )
    }
  }

  if (ext.tags !== undefined) {
    if (!Array.isArray(ext.tags) || ext.tags.length > KETTU_MAX_TAGS) {
      throw new Error(`${label}: extensions["sh.kettu"].tags must be an array of at most ${KETTU_MAX_TAGS} tags`)
    }
    for (let i = 0; i < ext.tags.length; i++) {
      const tag = ext.tags[i]
      if (
        typeof tag !== 'string' ||
        !tag.trim() ||
        tag.trim().length > KETTU_MAX_TAG_CHARS ||
        UNPRINTABLE_LINE_RE.test(tag)
      ) {
        throw new Error(
          `${label}: extensions["sh.kettu"].tags[${i}] must be 1..${KETTU_MAX_TAG_CHARS} printable chars`,
        )
      }
    }
  }

  // Validate extensions["sh.kettu"].settings declarations
  if (ext.settings !== undefined) {
    if (!Array.isArray(ext.settings) || ext.settings.length > 64) {
      throw new Error(`${label}: extensions["sh.kettu"].settings must be an array (<= 64 entries)`)
    }
    const seenKeys = new Set()
    ext.settings.forEach((/** @type {any} */ s, /** @type {number} */ idx) => {
      const at = `${label}: extensions["sh.kettu"].settings[${idx}]`
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error(`${at} must be an object`)
      if (s.type === 'section') {
        checkTextOrLocalizedMap(s.title, `${at}.title`, 2000, true)
        if (s.description !== undefined) {
          checkTextOrLocalizedMap(s.description, `${at}.description`, 2000, false)
        }
        return
      }
      if (
        typeof s.key !== 'string' ||
        !KETTU_SETTING_KEY_RE.test(s.key) ||
        seenKeys.has(s.key)
      ) {
        throw new Error(`${at}.key (${JSON.stringify(s.key)}) is invalid or duplicate`)
      }
      seenKeys.add(s.key)
      if (typeof s.type !== 'string' || !KETTU_SETTING_TYPES.has(s.type)) {
        throw new Error(`${at}.type (${JSON.stringify(s.type)}) is not a valid Kettu setting type`)
      }
      checkTextOrLocalizedMap(s.title, `${at}.title`, 2000, true)
      if (s.description !== undefined) {
        checkTextOrLocalizedMap(s.description, `${at}.description`, 2000, false)
      }
      if (s.type === 'secret' || s.type === 'model') {
        if (s.default !== undefined) throw new Error(`${at}.default is not allowed for ${s.type}`)
        return
      }
      if (s.type === 'boolean') {
        if (s.default !== undefined && typeof s.default !== 'boolean') {
          throw new Error(`${at}.default must be boolean`)
        }
        return
      }
      if (s.type === 'select' || s.type === 'multiselect') {
        const optsList = Array.isArray(s.options) ? s.options : []
        if (!optsList.length) throw new Error(`${at}.options must be non-empty for ${s.type}`)
        for (let oi = 0; oi < optsList.length; oi++) {
          const opt = optsList[oi]
          if (!opt || typeof opt !== 'object' || typeof opt.value !== 'string') {
            throw new Error(`${at}.options[${oi}] must have a string value`)
          }
          checkTextOrLocalizedMap(opt.title, `${at}.options[${oi}].title`, 2000, true)
        }
        if (s.type === 'select' && s.default !== undefined) {
          if (typeof s.default !== 'string' || !optsList.some((/** @type {any} */ o) => o.value === s.default)) {
            throw new Error(`${at}.default must match one of options[].value`)
          }
        }
        if (s.type === 'multiselect' && s.default !== undefined) {
          if (
            !Array.isArray(s.default) ||
            !s.default.every(
              (/** @type {any} */ v) =>
                typeof v === 'string' && optsList.some((/** @type {any} */ o) => o.value === v),
            )
          ) {
            throw new Error(`${at}.default must be an array of options[].value strings`)
          }
        }
        return
      }
      if (s.options !== undefined) {
        throw new Error(`${at}.options is only allowed on select or multiselect settings`)
      }
      if (s.type !== 'number' && s.unit !== undefined) {
        throw new Error(`${at}.unit is only allowed on number settings`)
      }
      if (s.type === 'number') {
        for (const numKey of ['min', 'max', 'step']) {
          if (s[numKey] !== undefined && (typeof s[numKey] !== 'number' || !Number.isFinite(s[numKey]))) {
            throw new Error(`${at}.${numKey} must be a finite number`)
          }
        }
        if (s.unit !== undefined) {
          checkTextOrLocalizedMap(s.unit, `${at}.unit`, KETTU_MAX_SETTING_UNIT_CHARS, false)
        }
        if (s.step !== undefined && s.step <= 0) {
          throw new Error(`${at}.step must be > 0`)
        }
        if (s.min !== undefined && s.max !== undefined && s.min > s.max) {
          throw new Error(`${at}.max must be >= min`)
        }
        const base = s.min ?? 0
        if (s.step !== undefined && s.max !== undefined) {
          if (!isStepAligned(s.max - base, s.step)) {
            throw new Error(
              `${at}.max (${s.max}) - min (${base}) must be divisible by step (${s.step})`,
            )
          }
        }
        if (s.default !== undefined) {
          if (typeof s.default !== 'number' || !Number.isFinite(s.default)) {
            throw new Error(`${at}.default must be a finite number`)
          }
          if (s.min !== undefined && s.default < s.min) {
            throw new Error(`${at}.default (${s.default}) is less than min (${s.min})`)
          }
          if (s.max !== undefined && s.default > s.max) {
            throw new Error(`${at}.default (${s.default}) exceeds max (${s.max})`)
          }
          if (s.step !== undefined) {
            if (!isStepAligned(s.default - base, s.step)) {
              throw new Error(
                `${at}.default (${s.default}) - min (${base}) must be divisible by step (${s.step})`,
              )
            }
          }
        }
        return
      }
      // Remaining string-backed setting types (string, text, url, folder, file, agent, color, shortcut, date)
      if (s.default !== undefined && typeof s.default !== 'string') {
        throw new Error(`${at}.default must be string for ${s.type}`)
      }
    })
  }
}

/**
 * Extracts a named `// @section:<name> ... // @endsection:<name>` block from src/engine.mjs.
 * @param {string} name
 * @returns {string}
 */
export function extractSection(name) {
  const re = new RegExp(
    `// @section:${name}\\n([\\s\\S]*?)\\n// @endsection:${name}`,
    'm',
  )
  const match = re.exec(engineSource)
  if (!match) throw new Error(`Missing engine section: ${name}`)
  return match[1].trim()
}

/**
 * Formats a portable Agent Plugins SKILL.md with frontmatter.
 * @param {string} name
 * @param {readonly [string, string]} tuple
 */
export function renderSkill(name, [description, body]) {
  return ['---', `name: ${name}`, `description: "${description.replaceAll('"', '\\"')}"`, '---', '', body.trim(), ''].join(
    '\n',
  )
}

/**
 * Formats a localized plugin README.md / README.zh-CN.md carrying full features,
 * permissions/hooks/tools/settings tables, and poteto (土豆姐) pstack & X prompt lineage.
 * @param {(typeof ALL_MODULES)[number]} mod
 * @param {'en' | 'zh-CN'} lang
 */
export function renderReadme(mod, lang) {
  const isZh = lang === 'zh-CN'
  const title = mod.locales[lang].title
  const summary = mod.locales[lang].description
  const doc = mod.readme?.[lang]
  if (!doc) throw new Error(`${mod.id}: missing readme.${lang} metadata in catalog.mjs`)

  const modVersion = 'version' in mod && typeof mod.version === 'string' ? mod.version : VERSION
  const lines = [`# ${title} (\`${mod.pluginName}\` v${modVersion})`, '', `> ${summary}`, '']

  if (isZh) {
    lines.push(
      '## 方法论溯源与致敬（Origins & Lineage）',
      '',
      doc.lineage,
      '',
      '- **原始灵感与方法论作者**：**土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** —— [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则与技能体系，以及她在 X 上公开分享的自治 Bot 提示词、上下文治理与 2026-12 三大决定级元技能实践。',
      '- **架构形态**：纯无界面（Headless，0 个 `views` / `slots`）、零外部定制 MCP（0 个 `mcp.json` / `process.run`），直接运行于 Kettu 常驻沙箱内存，即装即用优化任意用户自己的任何 Bot、工作流任务与定时例程。',
      '',
      '## 核心优化能力',
      '',
      ...doc.highlights.map((h) => `- ${h}`),
      '',
      '## 权限、钩子与能力清单',
      '',
      `- **申请权限**：${mod.permissions.length ? mod.permissions.map((p) => `\`${p}\``).join(', ') : '无'}`,
    )
    if (mod.events?.length) {
      lines.push(`- **监听生命周期钩子**：${mod.events.map((e) => `\`${e}\``).join(', ')}`)
    }
    if (mod.tools?.length) {
      lines.push(`- **沙箱原生工具**：${mod.tools.map((t) => `\`${t.name}\``).join(', ')}`)
    }
    const skillNames = Object.keys(mod.skills || {})
    if (skillNames.length) {
      lines.push(`- **随包便携技能 (\`SKILL.md\`)**：${skillNames.map((s) => `\`${s}\``).join(', ')}`)
    }
    if (mod.requires?.length) {
      lines.push(`- **依赖子插件 (\`requires\`)**：${mod.requires.map((r) => `\`${r}\``).join(', ')}`)
    }
    if (mod.settings?.length) {
      lines.push('', '## 可配置设置项（Kettu 原生插件卡片）', '')
      for (const s of mod.settings) {
        if (s.type === 'section') continue
        lines.push(
          `- **\`${s.key}\`**（${s.title['zh-CN']}，默认 \`${JSON.stringify(s.default)}\`）：${s.description?.['zh-CN'] ?? ''}`,
        )
      }
    }
    lines.push(
      '',
      '## 按需安装（On-Demand Modular Suite）',
      '',
      `本插件可单独按需安装（\`${GITHUB_PREFIX}${mod.id}\`），也可与 BotStack 其余无界面模块（\`pstack-router\`、\`context-guard\`、\`execution-guard\`、\`prose-diet\`、\`empirical-verify\` 或一键聚合包 \`suite\`）自由组合。源码仓库：${REPO_URL}`,
      '',
    )
  } else {
    lines.push(
      '## Origins & Lineage (`poteto` / `pstack` & X Prompts)',
      '',
      doc.lineage,
      '',
      "- **Methodology Author**: **poteto (Lauren Tan / [`@poteto`](https://x.com/poteto) · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@poteto`) autonomous Bot prompt architecture.",
      '- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.',
      '',
      '## Key Capabilities',
      '',
      ...doc.highlights.map((h) => `- ${h}`),
      '',
      '## Least-Privilege Surface',
      '',
      `- **Permissions**: ${mod.permissions.length ? mod.permissions.map((p) => `\`${p}\``).join(', ') : 'None'}`,
    )
    if (mod.events?.length) {
      lines.push(`- **Lifecycle Hooks**: ${mod.events.map((e) => `\`${e}\``).join(', ')}`)
    }
    if (mod.tools?.length) {
      lines.push(`- **Native Sandbox Tools**: ${mod.tools.map((t) => `\`${t.name}\``).join(', ')}`)
    }
    const skillNames = Object.keys(mod.skills || {})
    if (skillNames.length) {
      lines.push(`- **Portable Skills (\`SKILL.md\`)**: ${skillNames.map((s) => `\`${s}\``).join(', ')}`)
    }
    if (mod.requires?.length) {
      lines.push(`- **Required Modules (\`requires\`)**: ${mod.requires.map((r) => `\`${r}\``).join(', ')}`)
    }
    if (mod.settings?.length) {
      lines.push('', '## Declarative Settings', '')
      for (const s of mod.settings) {
        if (s.type === 'section') continue
        lines.push(
          `- **\`${s.key}\`** (${s.title.en}, default \`${JSON.stringify(s.default)}\`): ${s.description?.en ?? ''}`,
        )
      }
    }
    lines.push(
      '',
      '## On-Demand Modular Installation',
      '',
      `Install standalone via \`${GITHUB_PREFIX}${mod.id}\` or combine on demand with the other BotStack for Kettu headless modules (\`pstack-router\`, \`context-guard\`, \`execution-guard\`, \`prose-diet\`, \`empirical-verify\`, or \`suite\`). Repository: ${REPO_URL}`,
      '',
    )
  }

  const out = lines.join('\n')
  if (out.trim().length > KETTU_MAX_README_CHARS) {
    throw new Error(
      `${mod.id}: README (${lang}) exceeds Kettu ${KETTU_MAX_README_CHARS}-char limit (${out.trim().length} chars)`,
    )
  }
  return out
}

/**
 * Generates manifest, readable sandbox script, icon, READMEs, and skills for one modular Kettu plugin.
 * @param {(typeof ALL_MODULES)[number]} mod
 */
export function renderModule(mod) {
  const modVersion = 'version' in mod && typeof mod.version === 'string' ? mod.version : VERSION
  const kettuExt = {
    format: 1,
    kettu: '>=0.1.99',
    category: 'bots',
    tags: mod.keywords,
    title: {
      en: mod.locales.en.title,
      'zh-CN': mod.locales['zh-CN'].title,
    },
    description: {
      en: mod.locales.en.description,
      'zh-CN': mod.locales['zh-CN'].description,
    },
    script: './sh.kettu/main.js',
    api: 1,
    permissions: mod.permissions,
    ...(mod.events ? { events: mod.events } : {}),
    ...(mod.requires ? { requires: mod.requires } : {}),
    ...(mod.settings ? { settings: mod.settings } : {}),
    ...(mod.tools ? { tools: mod.tools } : {}),
    ...(mod.provides ? { provides: mod.provides } : {}),
  }

  const manifest = {
    $schema: 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json',
    name: mod.pluginName,
    displayName: mod.displayName,
    version: modVersion,
    description: mod.description,
    repository: REPO_URL,
    license: 'MIT',
    keywords: mod.keywords,
    category: 'bots',
    locales: mod.locales,
    extensions: {
      'sh.kettu': kettuExt,
    },
  }

  const engineBlocks = mod.sections
    .map((sec) => {
      const code = extractSection(sec)
      return code
        .split('\n')
        .map((line) => (line ? '  ' + line : ''))
        .join('\n')
    })
    .join('\n\n')

  const script = [
    '// @ts-check',
    '/// <reference types="@kettuai/plugin-api" />',
    `// ${mod.displayName} (${mod.pluginName} v${modVersion})`,
    "// Lineage: poteto (Lauren Tan / @poteto · 土豆姐)'s pstack & X Bot prompt architecture.",
    '// Headless Kettu Bot optimization module — zero custom UI, zero external MCP, pure sandbox ES2022.',
    '',
    ';(function () {',
    "  'use strict'",
    '',
    engineBlocks,
    '',
    mod.runtimeBody.trimEnd(),
    '})()',
    '',
  ].join('\n')

  // Guard sandbox & architectural invariants at build time
  const ext = manifest.extensions['sh.kettu']
  if ('views' in ext || 'slots' in ext) {
    throw new Error(`${mod.id}: UI views/slots are forbidden in headless Bot optimization modules`)
  }
  if (
    ext.permissions.some((p) =>
      ['process.run', 'native', 'bots.manage', 'automation', 'extensions.register', 'files.anywhere'].includes(
        p,
      ),
    )
  ) {
    throw new Error(`${mod.id}: Forbidden high-privilege or external-bridge permission`)
  }
  const executableOnly = script
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  if (/\b(?:Buffer|TextEncoder|TextDecoder|process|require)\b|\bimport\s*\(/.test(executableOnly)) {
    throw new Error(`${mod.id}: Forbidden non-sandbox identifier in sh.kettu/main.js`)
  }
  if (/\b(?:eval|Function)\s*\(/.test(script)) {
    throw new Error(
      `${mod.id}: Dynamic code evaluation (eval / Function constructor) is forbidden in Tier 2 plugin scripts`,
    )
  }
  if (/\(\?<[=!]/.test(executableOnly)) {
    throw new Error(`${mod.id}: Regex lookbehind is forbidden for cross-engine QuickJS safety`)
  }
  if (/[\x08\x0b\x0c]/.test(script)) {
    throw new Error(
      `${mod.id}: Control character from unescaped template literal (\\b, \\v, or \\f) detected in sh.kettu/main.js`,
    )
  }
  if (/(?:^|[^\\a-zA-Z0-9_])\/(?:\^)?[sdwSDW][+*?]?\//.test(executableOnly)) {
    throw new Error(
      `${mod.id}: Unescaped template-literal regex class detected (e.g. /s/ or /s+/ instead of /\\s/)`,
    )
  }

  validateKettuManifest(manifest, `${mod.id}/plugin.json`)
  validateKettuIconPng(iconPngBuffer, `${mod.id}/assets/icon.png`)

  /** @type {Record<string, string | Buffer>} */
  const files = {
    'plugin.json': JSON.stringify(manifest, null, 2) + '\n',
    'sh.kettu/main.js': script,
    'README.md': renderReadme(mod, 'en'),
    'README.zh-CN.md': renderReadme(mod, 'zh-CN'),
    'assets/icon.png': iconPngBuffer,
  }
  for (const [skillName, tuple] of Object.entries(mod.skills || {})) {
    files[`skills/${skillName}/SKILL.md`] = renderSkill(skillName, tuple)
  }
  return files
}

/**
 * Lists all relative POSIX file paths inside `root` for drift / stray-file checking.
 * @param {string} root
 * @param {string} [prefix]
 * @returns {string[]}
 */
function listRelativeFiles(root, prefix = '') {
  if (!existsSync(root)) return []
  /** @type {string[]} */
  const out = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    const full = join(root, entry.name)
    if (entry.isDirectory()) {
      out.push(...listRelativeFiles(full, rel))
    } else {
      out.push(rel)
    }
  }
  return out
}

/**
 * Builds or checks all modular plugins under `packages/kettu/plugins/<id>/`.
 * @param {{ checkOnly?: boolean, outRoot?: string, moduleIds?: string[] }} [opts]
 */
export function buildSuite(opts = {}) {
  const outRoot = opts.outRoot ?? join(pkgRoot, 'plugins')
  const selectedIds = opts.moduleIds ?? ALL_MODULES.map((m) => m.id)
  const selected = selectedIds.map((id) => {
    const found = ALL_MODULES.find((m) => m.id === id || m.pluginName === id)
    if (!found) throw new Error(`Unknown BotStack Kettu module: ${id}`)
    return found
  })

  for (const mod of selected) {
    const modDir = join(outRoot, mod.id)
    const files = renderModule(mod)
    if (opts.checkOnly) {
      const expectedKeys = new Set(Object.keys(files))
      for (const diskRel of listRelativeFiles(modDir)) {
        if (!expectedKeys.has(diskRel)) {
          throw new Error(`Unexpected extra file in generated plugin directory: plugins/${mod.id}/${diskRel}`)
        }
      }
      for (const [rel, expected] of Object.entries(files)) {
        const target = join(modDir, rel)
        if (!existsSync(target)) {
          throw new Error(`Missing generated plugin file: plugins/${mod.id}/${rel}`)
        }
        if (Buffer.isBuffer(expected)) {
          const actualBuf = readFileSync(target)
          if (Buffer.compare(actualBuf, expected) !== 0) {
            throw new Error(`Out-of-date binary plugin file: plugins/${mod.id}/${rel} (run npm run build)`)
          }
        } else {
          const actual = readFileSync(target, 'utf8')
          if (actual !== expected) {
            throw new Error(`Out-of-date plugin file: plugins/${mod.id}/${rel} (run npm run build)`)
          }
        }
      }
    } else {
      rmSync(modDir, { recursive: true, force: true })
      for (const [rel, content] of Object.entries(files)) {
        const target = join(modDir, rel)
        mkdirSync(dirname(target), { recursive: true })
        if (Buffer.isBuffer(content)) {
          writeFileSync(target, content)
        } else {
          writeFileSync(target, content, 'utf8')
        }
      }
    }
  }
  return selected.map((m) => m.id)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const checkOnly = process.argv.includes('--check')
  const built = buildSuite({ checkOnly })
  if (!process.argv.includes('--quiet')) {
    console.log(
      `botstack-kettu: ${checkOnly ? 'verified' : 'built'} ${built.length} modular plugins (${built.join(', ')})`,
    )
  }
}
