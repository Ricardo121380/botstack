// @ts-check
/// <reference types="@kettuai/plugin-api" />
// BotStack · Execution & Policy Guard (botstack-execution-guard v1.1.0)
// Lineage: poteto (Lauren Tan / @poteto · 土豆姐)'s pstack & X Bot prompt architecture.
// Headless Kettu Bot optimization module — zero custom UI, zero external MCP, pure sandbox ES2022.

;(function () {
  'use strict'

  const POTETO_LINEAGE = Object.freeze({
    author: 'poteto (Lauren Tan / @poteto · 土豆姐)',
    methodology:
      'pstack 24 engineering principles + Dec 2026 3 elemental meta-skills + X (@poteto) Bot prompt architecture',
    pillars: Object.freeze({
      'pstack-router':
        'cursor/plugins/pstack (24 principle leaves, 20 playbooks, full /reframe & /sharpen, /in-your-own-words, /swarm coordinate_work) + X (@poteto) Dec 2026 /design-principles & /project-goals',
      'context-guard':
        'pstack Guard the Context Window + X (@poteto) single-front-desk ketchup / bro catch-up brief, session-pickup & <=1,600B delta handoffs',
      'execution-guard':
        'pstack Encode Lessons in Structure, Boundary Discipline, Separate Before Serializing Shared State + X (@poteto) "shift left" & /correct 4-rung enforcement',
      'prose-diet':
        'pstack no-prose ablation, /no-comments (Comment Sicko), /unslop + poteto/brainmaxxing (reflect capture vs meditate pruning, 32 KiB prose budget)',
      'empirical-verify':
        'pstack Prove It Works, Explain the Number, benchmark-checklist, /statechart + X (@poteto) Dec 2026 /empirical-research & poteto/verification-skill-example',
    }),
  })

  /**
   * Exact zero-allocation UTF-8 byte counter for pure ES2022 sandboxes (matches Buffer.byteLength).
   * @param {string} s
   * @returns {number}
   */
  function utf8Bytes(s) {
    let bytes = 0
    for (let i = 0, len = s.length; i < len; i++) {
      const code = s.charCodeAt(i)
      if (code < 0x80) {
        bytes += 1
      } else if (code < 0x800) {
        bytes += 2
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
        const next = s.charCodeAt(i + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          bytes += 4
          i++
        } else {
          bytes += 3
        }
      } else {
        bytes += 3
      }
    }
    return bytes
  }

  /**
   * Fast dual-32-bit FNV-1a / Murmur-mixed non-cryptographic fingerprint.
   * Hashes every UTF-16 code unit (zero interior dead zones) for all strings up to 16,384 chars
   * (covering 100% of pstackRoute goals and normal shell commands), and hashes head (32),
   * tail (32), plus 16 strided 4-char windows (128 code units total) on >16 KiB payloads.
   * @param {string} s
   * @returns {string}
   */
  function fastHash(s) {
    const len = s.length
    let h1 = 0x811c9dc5 ^ len
    let h2 = 0x9e3779b9 ^ len
    if (len <= 16384) {
      let i = 0
      const end4 = len - 3
      for (; i < end4; i += 4) {
        const w0 = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16)
        const w1 = s.charCodeAt(i + 2) | (s.charCodeAt(i + 3) << 16)
        h1 = Math.imul(h1 ^ w0, 0x01000193)
        h2 = Math.imul(h2 ^ w1, 0x85ebca6b)
        h1 = Math.imul(h1 ^ (w1 >>> 11), 0x01000193)
        h2 = Math.imul(h2 ^ (w0 >>> 7), 0xc2b2ae35)
      }
      for (; i < len; i++) {
        const c = s.charCodeAt(i)
        h1 = Math.imul(h1 ^ c, 0x01000193)
        h2 = Math.imul(h2 ^ ((c << 5) | (c >>> 11)), 0x85ebca6b)
      }
    } else {
      for (let i = 0; i < 32; i += 2) {
        const a = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16)
        const z = s.charCodeAt(len - 32 + i) | (s.charCodeAt(len - 31 + i) << 16)
        h1 = Math.imul(h1 ^ a, 0x01000193)
        h1 = Math.imul(h1 ^ z, 0x01000193)
        h2 = Math.imul(h2 ^ ((a << 3) ^ z), 0x85ebca6b)
      }
      const span = len - 68
      const useShift = span <= 0x7ffffff
      for (let k = 0; k < 16; k++) {
        const base = 32 + (useShift ? (k * span) >>> 4 : Math.floor((k * span) / 16))
        const w0 = s.charCodeAt(base) | (s.charCodeAt(base + 1) << 16)
        const w1 = s.charCodeAt(base + 2) | (s.charCodeAt(base + 3) << 16)
        h1 = Math.imul(h1 ^ w0, 0x01000193)
        h2 = Math.imul(h2 ^ w1, 0xc2b2ae35)
      }
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 0x85ebca6b)
    h2 = Math.imul(h2 ^ (h2 >>> 13), 0xc2b2ae35)
    return (h1 >>> 0) + ':' + (h2 >>> 0)
  }

  /**
   * Fast O(1) bounded Map cache lookup (zero V8 OrderedHashMap delete/reinsert churn on hit).
   * @template V
   * @param {Map<string, V>} map
   * @param {string} key
   * @returns {V | undefined}
   */
  function lruGet(map, key) {
    return map.get(key)
  }

  /**
   * @template V
   * @param {Map<string, V>} map
   * @param {string} key
   * @param {V} val
   * @param {number} cap
   */
  function lruSet(map, key, val, cap) {
    if (!map.has(key) && map.size >= cap) {
      const oldest = map.keys().next().value
      if (oldest !== undefined) map.delete(oldest)
    }
    map.set(key, val)
  }

  /**
   * Checks whether a Kettu session origin is covered by the user's configured sessionScope.
   * @param {string | undefined} origin
   * @param {string} scope
   * @returns {boolean}
   */
  function matchesSessionScope(origin, scope) {
    if (scope === 'all_sessions') return true
    if (!origin) return false
    if (scope === 'bots_only') return origin === 'bot_main' || origin === 'bot_work'
    return (
      origin === 'bot_main' ||
      origin === 'bot_work' ||
      origin === 'task' ||
      origin === 'routine' ||
      origin === 'subagent'
    )
  }

  const SECRET_LEAK_RE =
    /(?:\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w.-]{12,}|-----BEGIN (?:\w+ )?PRIVATE KEY-----|(?:api[_-]?key|password|secret|token)["']?\s*[:=]\s*["']?[a-z0-9+_./=-]{12,}|bearer\s+[\w.-]{12,}|AKIA[A-Z0-9]{16})/i

  const PRIVATE_PATH_RE = /(?:\/(?:Users|home)\/[^/\s]+|[a-z]:\\Users\\[^\\\s]+)/i

  const VERIFY_ONLY_RE =
    /(?:\bverify[ -]only\b|\bverification[ -]only\b|\[verify\]|仅验证|只做验证|仅验收|测试只读)/i

  /**
   * Linear O(N) shell tokenizer without backtracking regexes.
   * @param {string} cmd
   * @returns {string[][]}
   */
  function tokenizeShell(cmd) {
    /** @type {string[][]} */
    const segments = []
    /** @type {string[]} */
    let cur = []
    let tok = ''
    let hasTok = false
    let quote = ''
    const pushTok = () => {
      if (hasTok) {
        cur.push(tok)
        tok = ''
        hasTok = false
      }
    }
    const pushSeg = () => {
      pushTok()
      if (cur.length) {
        segments.push(cur)
        cur = []
      }
    }
    for (let i = 0, len = cmd.length; i < len; i++) {
      const ch = cmd[i]
      if (quote === "'") {
        if (ch === "'") quote = ''
        else tok += ch
        continue
      }
      if (quote === '"') {
        if (ch === '"') quote = ''
        else if (ch === '\\' && i + 1 < len && '"\\$`\n'.includes(cmd[i + 1])) tok += cmd[++i]
        else tok += ch
        continue
      }
      if (ch === "'" || ch === '"') {
        quote = ch
        hasTok = true
        continue
      }
      if (ch === '\\' && i + 1 < len) {
        tok += cmd[++i]
        hasTok = true
        continue
      }
      if (ch === '\n' || ch === ';' || ch === '|') {
        if (ch === '|' && cmd[i + 1] === '|') i++
        pushSeg()
        continue
      }
      if (ch === '&' && cmd[i + 1] === '&') {
        i++
        pushSeg()
        continue
      }
      if (ch === ' ' || ch === '\t' || ch === '\r') {
        pushTok()
        continue
      }
      tok += ch
      hasTok = true
    }
    pushSeg()
    return segments
  }

  /**
   * Quote-aware O(N) detector for shell redirections and file-mutating commands targeting paths
   * matched by `targetRe`. Ignores fd duplications (`2>&1`), `/dev/null`, quoted arrows (`"a -> b"`),
   * redirects to unrelated files (`git diff AGENTS.md > /tmp/out.patch`), and backup reads (`cp MEMORY.md /tmp/bak`).
   * @param {string} cmd
   * @param {RegExp} targetRe
   * @returns {{ kind: 'overwrite' | 'append' | 'edit', target: string } | null}
   */
  function inspectShellPathWrites(cmd, targetRe) {
    if (!cmd) return null
    // 1. Scan unquoted redirection operators (`>`, `>|`, `&>`, `>>`, `&>>`) and extract target token
    let quote = ''
    const len = cmd.length
    for (let i = 0; i < len; i++) {
      const ch = cmd[i]
      if (quote === "'") {
        if (ch === "'") quote = ''
        continue
      }
      if (quote === '"') {
        if (ch === '"') quote = ''
        else if (ch === '\\' && i + 1 < len) i++
        continue
      }
      if (ch === "'" || ch === '"') {
        quote = ch
        continue
      }
      if (ch === '\\' && i + 1 < len) {
        i++
        continue
      }
      if (ch === '#') {
        // Unquoted shell comment runs to end of line
        while (i < len && cmd[i] !== '\n') i++
        continue
      }
      if (ch !== '>') continue
      const prev = i > 0 ? cmd[i - 1] : ''
      // Skip `->` or `=>` unquoted tokens when part of an expression/flag
      if (prev === '-' || prev === '=') continue
      let isAppend = false
      let cursor = i + 1
      if (cursor < len && cmd[cursor] === '>') {
        isAppend = true
        cursor++
      } else if (cursor < len && cmd[cursor] === '|') {
        cursor++
      } else if (cursor < len && cmd[cursor] === '&') {
        // `2>&1` or `>&2` fd duplication (or `>& file` in bash when not digits/-)
        let fdEnd = cursor + 1
        if (fdEnd < len && cmd[fdEnd] === '-') {
          i = fdEnd
          continue
        }
        while (fdEnd < len && cmd.charCodeAt(fdEnd) >= 48 && cmd.charCodeAt(fdEnd) <= 57) fdEnd++
        if (fdEnd > cursor + 1 && (fdEnd >= len || /[\s;|&)]/.test(cmd[fdEnd]))) {
          i = fdEnd - 1
          continue
        }
        cursor++
      }
      while (cursor < len && (cmd[cursor] === ' ' || cmd[cursor] === '\t')) cursor++
      if (cursor >= len) break
      let target = ''
      let tQuote = ''
      while (cursor < len) {
        const tc = cmd[cursor]
        if (tQuote === "'") {
          if (tc === "'") tQuote = ''
          else target += tc
          cursor++
          continue
        }
        if (tQuote === '"') {
          if (tc === '"') tQuote = ''
          else if (tc === '\\' && cursor + 1 < len) target += cmd[++cursor]
          else target += tc
          cursor++
          continue
        }
        if (tc === "'" || tc === '"') {
          tQuote = tc
          cursor++
          continue
        }
        if (tc === '\\' && cursor + 1 < len) {
          target += cmd[++cursor]
          cursor++
          continue
        }
        if (tc === ' ' || tc === '\t' || tc === '\r' || tc === '\n' || tc === ';' || tc === '|' || tc === '&' || tc === ')' || tc === '>') {
          break
        }
        target += tc
        cursor++
      }
      i = cursor - 1
      if (!target || target === '/dev/null' || target === 'nul') continue
      if (targetRe.test(target)) {
        return { kind: isAppend ? 'append' : 'overwrite', target }
      }
    }

    // 2. Scan mutating shell utilities per command segment (`rm`, `unlink`, `truncate`, `tee`, `sed -i`, `perl -pi`, `mv`, `cp`)
    let appendHit = /** @type {{ kind: 'overwrite' | 'append' | 'edit', target: string } | null} */ (null)
    const segments = cmd.indexOf('\n') >= 0 || /;|&&|\||["'\\]|\b(?:rm|unlink|truncate|tee|sed|perl|ruby|mv|cp|install)\b/.test(cmd)
      ? tokenizeShell(cmd)
      : []
    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s]
      let i = 0
      while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) i++
      while (i < seg.length && /^(?:sudo|env|command|nohup|xargs)$/.test(seg[i])) {
        i++
        while (i < seg.length && (seg[i].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i]))) i++
      }
      if (i >= seg.length) continue
      const rawBin = seg[i]
      const slash = Math.max(rawBin.lastIndexOf('/'), rawBin.lastIndexOf('\\'))
      const bin = (slash >= 0 ? rawBin.slice(slash + 1) : rawBin).toLowerCase()
      const rest = seg.slice(i + 1)

      if (bin === 'rm' || bin === 'unlink' || bin === 'truncate') {
        for (let j = 0; j < rest.length; j++) {
          const a = rest[j]
          if (a === '-s' || a === '--size' || a === '-r' && bin === 'truncate') {
            if (bin === 'truncate') j++
            continue
          }
          if (a.startsWith('-') && a !== '--') continue
          if (a !== '--' && targetRe.test(a)) return { kind: 'overwrite', target: a }
        }
      } else if (bin === 'tee') {
        let isAppend = false
        for (let j = 0; j < rest.length; j++) {
          const a = rest[j]
          if (a === '-a' || a === '--append' || /^-[A-Za-z]*a/.test(a)) {
            isAppend = true
            continue
          }
          if (a.startsWith('-')) continue
          if (targetRe.test(a)) {
            if (!isAppend) return { kind: 'overwrite', target: a }
            appendHit = { kind: 'append', target: a }
          }
        }
      } else if (bin === 'sed') {
        let inPlace = false
        let explicitScript = false
        /** @type {string[]} */
        const positional = []
        for (let j = 0; j < rest.length; j++) {
          const a = rest[j]
          if (a === '-i') {
            inPlace = true
            if (j + 1 < rest.length && rest[j + 1] === '') j++
            continue
          }
          if (a === '--in-place' || a.startsWith('--in-place=') || /^-[A-Za-z]*i/.test(a)) {
            inPlace = true
            continue
          }
          if (a === '-e' || a === '--expression' || a === '-f' || a === '--file') {
            explicitScript = true
            j++
            continue
          }
          if (a.startsWith('--expression=') || a.startsWith('--file=')) {
            explicitScript = true
            continue
          }
          if (a.startsWith('-') && a !== '--') continue
          if (a !== '--') positional.push(a)
        }
        if (inPlace) {
          const targets = explicitScript ? positional : positional.slice(1)
          for (let j = 0; j < targets.length; j++) {
            if (targetRe.test(targets[j])) return { kind: 'edit', target: targets[j] }
          }
        }
      } else if (bin === 'perl' || bin === 'ruby') {
        let inPlace = false
        for (let j = 0; j < rest.length; j++) {
          if (/^-[A-Za-z]*i/.test(rest[j])) inPlace = true
        }
        if (inPlace) {
          for (let j = 0; j < rest.length; j++) {
            const a = rest[j]
            if (a === '-e' || a === '-E') {
              j++
              continue
            }
            if (a.startsWith('-')) continue
            if (targetRe.test(a)) return { kind: 'edit', target: a }
          }
        }
      } else if (bin === 'mv') {
        for (let j = 0; j < rest.length; j++) {
          const a = rest[j]
          if (a === '-t' || a === '--target-directory') {
            j++
            if (j < rest.length && targetRe.test(rest[j])) return { kind: 'overwrite', target: rest[j] }
            continue
          }
          if (a.startsWith('-') && a !== '--') continue
          if (a !== '--' && targetRe.test(a)) return { kind: 'overwrite', target: a }
        }
      } else if (bin === 'cp' || bin === 'install') {
        /** @type {string[]} */
        const positional = []
        let targetDir = ''
        for (let j = 0; j < rest.length; j++) {
          const a = rest[j]
          if (a === '-t' || a === '--target-directory') {
            targetDir = rest[++j] || ''
            continue
          }
          if (a.startsWith('--target-directory=')) {
            targetDir = a.slice('--target-directory='.length)
            continue
          }
          if (a.startsWith('-') && a !== '--') continue
          if (a !== '--') positional.push(a)
        }
        const dest = targetDir || (positional.length >= 2 ? positional[positional.length - 1] : '')
        if (dest && targetRe.test(dest)) return { kind: 'overwrite', target: dest }
      }
    }
    return appendHit
  }

  const DESTRUCTIVE_CMD_RE =
    /\b(?:rm\s+(?:-[A-Za-z]*r[A-Za-z]*\s+(?:-[A-Za-z]+\s+)*|--recursive\s+(?:--\S+\s+|-[A-Za-z]+\s+)*|-[A-Za-z]*f[A-Za-z]*\s+-[A-Za-z]*r[A-Za-z]*\s+)(?:--no-preserve-root\s+)?(?:\/\*?|~(?:\/\*?)?|\$(?:HOME|\{HOME\})(?:\/\*?)?)(?:\s|[;|&]|$)|git\s+(?:reset\s+--hard|clean\s+-[A-Za-z]*f)|git\s+push\b[^\n;|&]*(?:\s(?:--force(?:-with-lease)?|-f)(?:\s|$)|\s\+[A-Za-z0-9_./-]+)|mkfs(?:\.\w+)?\s)/i
  const TEST_FILE_RE =
    /(?:\btests?[\\/]|__tests__|[.](?:spec|test)[.][a-z0-9]+$|(?:^|[\\/])test_[^\\/]+\.py$|_test\.(?:py|go|rs)$)/i
  const SHELL_WRITE_RE = /(?:>>?|sed\s+-i|perl\s+-pi|\b(?:rm|mv|cp|tee|truncate)\s)/
  const EDIT_TOOL_RE = /edit|write|patch|delete|replace|create_file/i

  /**
   * Escapes regex metacharacters.
   * @param {string} s
   * @returns {string}
   */
  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  /**
   * Parses a comma- or newline-separated user setting into unique trimmed tokens.
   * @param {string} raw
   * @returns {string[]}
   */
  function parseRuleList(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return []
    const seen = new Set()
    const out = []
    const parts = raw.split(/[,\r\n]+/)
    for (let i = 0; i < parts.length && out.length < 128; i++) {
      const item = parts[i].trim()
      if (item && item.length <= 128 && !seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase())
        out.push(item)
      }
    }
    return out
  }

  /**
   * O(1) char-code check matching `[\w.#-]` without regex lookbehinds,
   * ensuring 100% QuickJS / JavaScriptCore / V8 ES2022 compatibility.
   * @param {number} c
   * @returns {boolean}
   */
  function isPolicyPrevTokenChar(c) {
    return (
      (c >= 48 && c <= 57) || // 0-9
      (c >= 65 && c <= 90) || // A-Z
      (c >= 97 && c <= 122) || // a-z
      c === 95 || // _
      c === 46 || // .
      c === 35 || // #
      c === 45 // -
    )
  }

  /**
   * Pre-compiles bannedModels, bannedEfforts, and bannedRules into a single-pass fast-reject DFA
   * plus lookbehind-free category matchers. Compiled once per settings change instead of per call.
   * @param {string} rawModels
   * @param {string} rawEfforts
   * @param {string} rawRules
   */
  function compilePolicy(rawModels, rawEfforts, rawRules) {
    const models = parseRuleList(rawModels)
    const efforts = parseRuleList(rawEfforts)
    const rules = parseRuleList(rawRules)
    const all = [...models, ...efforts, ...rules].sort((a, b) => b.length - a.length)
    if (!all.length) {
      return {
        empty: true,
        fastRe: /** @type {RegExp | null} */ (null),
        categories: /** @type {readonly { code: string, re: RegExp }[]} */ ([]),
      }
    }
    const fastRe = new RegExp('(?:' + all.map(escapeRegex).join('|') + ')', 'i')
    /** @type {{ code: string, re: RegExp }[]} */
    const categories = []
    for (const [code, list] of /** @type {const} */ ([
      ['model', models],
      ['effort', efforts],
      ['rule', rules],
    ])) {
      if (list.length) {
        const ordered = [...list].sort((a, b) => b.length - a.length)
        categories.push({
          code,
          re: new RegExp('(?:' + ordered.map(escapeRegex).join('|') + ')(?![\\w-]|\\.\\w)', 'gi'),
        })
      }
    }
    return { empty: false, fastRe, categories }
  }

  const EXPLICIT_ASSIGN_BEFORE_RE =
    /(?:使用|启用|选择|派发|改为|切换为|指派|\buse|\bassign|\b(?:model|effort)\s*=)\s*[`'"]?$/i
  const BANNED_LIST_BEFORE_RE =
    /(?:常规禁|禁用|严禁|禁止使用|禁用模型|\bbanned)(?:[\s`'"：:]*[a-zA-Z0-9_.-]+[\s`'"]*(?:、|,\s*|\s+or\s+))*[\s`'"：:]*$/i
  const OLD_MODEL_AFTER_RE =
    /^[\s`'"]*(?:(?:已|现已)?(?:淘汰|撤销|禁用|废弃|停用)|(?:切换|迁移|升级|更换)(?:为|到|至)|\b(?:retired|deprecated|banned|disabled)\b)/i
  const NEGATION_BEFORE_RE =
    /(?:禁止|禁用|严禁|不得|不用|不要|不可|不挂|停用|撤销|废弃|覆盖旧版|0\s*%|\b(?:ban(?:ned)?|never|avoid|not|disable[d]?|obsolete|revoke[d]?|replace)\b)\s*(?:(?:再|使用|启用|选择|指定|挂|模型|use|using|model|effort|of|the)\s*)*[:：=\s"'`]*$/i
  const DEPRECATED_AFTER_RE =
    /^[\s`'"]*(?:(?:low|medium|high|xhigh|max|ultra)\s*)?(?:改为|改用|转为|→|->|已废弃|已撤销|已淘汰|retired|deprecated|banned|disabled)/i
  const EFFORT_CONTEXT_RE =
    /(?:--effort\b|effort|推理|强度|使用|指定|设为|改为|\b[\w.-]+-\w+)\s*[:：=\s"'`]*$/i

  /**
   * Lints text/command against a pre-compiled policy automaton.
   * Clean inputs exit in one C-level RegExp scan (~300ns) with zero line splitting or allocations.
   * @param {string} text
   * @param {ReturnType<typeof compilePolicy>} compiled
   * @returns {{ line: number, code: string, match: string }[]}
   */
  function lintWithCompiledPolicy(text, compiled) {
    if (!text || compiled.empty || !compiled.fastRe || !compiled.fastRe.test(text)) return []
    /** @type {{ line: number, code: string, match: string }[]} */
    const violations = []
    const lines = text.split(/\r?\n/)
    for (let c = 0; c < compiled.categories.length; c++) {
      const { code, re } = compiled.categories[c]
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        re.lastIndex = 0
        let m
        while ((m = re.exec(line)) !== null) {
          const idx = m.index
          if (idx > 0 && isPolicyPrevTokenChar(line.charCodeAt(idx - 1))) {
            re.lastIndex = idx + 1
            continue
          }
          const before =
            line
              .slice(Math.max(0, idx - 192), idx)
              .split(/[,，;；。!?！？|]|\b(?:but|then|instead)\b|但是|改为|改用|转为/i)
              .at(-1) || ''
          const after = line.slice(idx + m[0].length, idx + m[0].length + 96)
          const explicitFlag = /--(?:model|effort)(?:\s*=\s*|\s+)["'`]?$/i.test(before)
          const explicitAssign = explicitFlag || EXPLICIT_ASSIGN_BEFORE_RE.test(before)
          const oldModel =
            code === 'model' &&
            ((!explicitAssign && OLD_MODEL_AFTER_RE.test(after)) || BANNED_LIST_BEFORE_RE.test(before))
          if (
            !explicitFlag &&
            (oldModel ||
              NEGATION_BEFORE_RE.test(before) ||
              (!explicitAssign && DEPRECATED_AFTER_RE.test(after)))
          ) {
            continue
          }
          if (code === 'effort' && !explicitFlag) {
            if (/^\s*\(/.test(after)) continue
            const bareLine = line.trim().toLowerCase() === m[0].toLowerCase()
            if (!bareLine && !EFFORT_CONTEXT_RE.test(before)) continue
          }
          violations.push({ line: i + 1, code, match: m[0] })
          break
        }
      }
    }
    return violations.sort((a, b) => a.line - b.line)
  }

  let lastSigTool = ''
  let lastSigKind = ''
  let lastSigCmd = ''
  let lastSigPaths = ''
  let lastSigOut = ''

  /**
   * Computes O(1) bounded tool-call signature for sliding-window loop breaking.
   * @param {{ tool: string, kind?: string, command?: string | null, paths?: readonly string[] }} req
   * @returns {string}
   */
  function toolSignature(req) {
    const cmd = req.command || ''
    const kind = req.kind || ''
    const p0 = req.paths && req.paths.length === 1 ? req.paths[0] : req.paths && req.paths.length ? req.paths.join('\0') : ''
    if (req.tool === lastSigTool && kind === lastSigKind && cmd === lastSigCmd && p0 === lastSigPaths) {
      return lastSigOut
    }
    const out = req.tool + '|' + kind + '|' + fastHash(cmd) + '|' + (p0.length <= 64 ? p0 : fastHash(p0))
    lastSigTool = req.tool
    lastSigKind = kind
    lastSigCmd = cmd
    lastSigPaths = p0
    lastSigOut = out
    return out
  }
  const SUPPRESSION_INJECT_RE =
    /(?:@ts-ignore\b|@ts-nocheck\b|eslint-disable(?:-next-line|-line)?\b|biome-ignore\b|#\s*(?:type:\s*ignore|noqa)\b|#\[allow\(|\/\/\s*nolint\b|\b(?:it|test|describe)\.skip\s*\()/i

  /**
   * Detects shell commands injecting lint/type suppressions or `.skip(` test bypasses (poteto's Shift Left).
   * Only checks mutating shell commands (`>`, `>>`, `tee`, `sed -i`, `perl -pi`, `cat <<`) to avoid flagging grep/search.
   * @param {string} cmd
   * @returns {string | null}
   */
  function inspectSuppressionWrite(cmd) {
    if (!cmd || !SHELL_WRITE_RE.test(cmd)) return null
    const m = SUPPRESSION_INJECT_RE.exec(cmd)
    return m ? m[0] : null
  }


  /** @type {Map<string, { sig: string, tool: string, kind: string, cmd: string, pathsKey: string, count: number, at: number }>} */
  const recentCalls = new Map()
  /** @type {Map<string, { sig: string, tool: string, kind: string, cmd: string, pathsKey: string, at: number }>} */
  const seenBeforeTool = new Map()
  /** @type {Set<string>} */
  const verifySessions = new Set()
  const stats = {
    checked: 0,
    loops: 0,
    destructive: 0,
    secrets: 0,
    testTamper: 0,
    suppressions: 0,
    policy: 0,
  }

  let cachedRawModels = ''
  let cachedRawEfforts = 'max, ultra'
  let cachedRawRules = ''
  let compiledPolicy = compilePolicy(cachedRawModels, cachedRawEfforts, cachedRawRules)
  let lastStatusAt = -Infinity

  /**
   * @param {string} m
   * @param {string} e
   * @param {string} r
   */
  function ensureCompiledPolicy(m, e, r) {
    if (m !== cachedRawModels || e !== cachedRawEfforts || r !== cachedRawRules) {
      cachedRawModels = m
      cachedRawEfforts = e
      cachedRawRules = r
      compiledPolicy = compilePolicy(m, e, r)
    }
    return compiledPolicy
  }

  async function syncSettings() {
    const [
      enabled,
      sessionScope,
      loopLimit,
      blockDestructive,
      blockSecrets,
      protectTests,
      guardSuppressions,
      bannedModels,
      bannedEfforts,
      bannedRules,
      strictMode,
    ] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'loopLimit'),
      kettu.call('settings.get', 'blockDestructive'),
      kettu.call('settings.get', 'blockSecrets'),
      kettu.call('settings.get', 'protectTests'),
      kettu.call('settings.get', 'guardSuppressions'),
      kettu.call('settings.get', 'bannedModels'),
      kettu.call('settings.get', 'bannedEfforts'),
      kettu.call('settings.get', 'bannedRules'),
      kettu.call('settings.get', 'strictMode'),
    ])
    const policy = ensureCompiledPolicy(
      String(bannedModels ?? ''),
      String(bannedEfforts ?? 'max, ultra'),
      String(bannedRules ?? ''),
    )
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      loopLimit: typeof loopLimit === 'number' && loopLimit >= 2 ? Math.floor(loopLimit) : 4,
      blockDestructive: blockDestructive !== false,
      blockSecrets: blockSecrets !== false,
      protectTests: protectTests === true,
      guardSuppressions: guardSuppressions === true,
      strictMode: strictMode === true,
      policy,
    }
  }

  /** @param {import('@kettuai/plugin-api').SessionInfo | undefined} session */
  function trackVerifyTitle(session) {
    if (!session || typeof session.id !== 'string') return
    if (session.title && VERIFY_ONLY_RE.test(session.title)) {
      if (!verifySessions.has(session.id) && verifySessions.size >= 256) {
        const first = verifySessions.values().next().value
        if (first !== undefined) verifySessions.delete(first)
      }
      verifySessions.add(session.id)
    } else {
      verifySessions.delete(session.id)
    }
  }

  kettu.on('session.created', (p) => trackVerifyTitle(p?.session))
  kettu.on('session.renamed', (p) => trackVerifyTitle(p?.session))
  kettu.on('session.archived', (p) => {
    const id = p?.session?.id
    if (typeof id === 'string') {
      recentCalls.delete(id)
      seenBeforeTool.delete(id)
      verifySessions.delete(id)
    }
  })

  /**
   * @param {string} sessionId
   * @param {import('@kettuai/plugin-api').SessionInfo | undefined} session
   * @param {{ tool?: string, kind?: string, command?: string | null, paths?: string[] } | undefined} request
   * @param {'beforeTool' | 'permissionRequested'} sourceHook
   */
  async function inspectToolRequest(sessionId, session, request, sourceHook) {
    if (!request || typeof request !== 'object') return null
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) {
      return null
    }
    if (session) trackVerifyTitle(session)

    const tool = String(request.tool || '')
    const kind = String(request.kind || '')
    const cmd = typeof request.command === 'string' ? request.command : ''
    const paths = Array.isArray(request.paths) ? request.paths : []
    const pathsKey = paths.length === 0 ? '' : paths.length === 1 ? paths[0] : paths.join('\0')
    const now = Date.now()
    const sig = toolSignature({ tool, kind, command: cmd, paths })
    let shouldCount = true
    if (sourceHook === 'beforeTool') {
      lruSet(seenBeforeTool, sessionId, { sig, tool, kind, cmd, pathsKey, at: now }, 256)
    } else {
      const prior = seenBeforeTool.get(sessionId)
      if (
        prior &&
        prior.sig === sig &&
        prior.tool === tool &&
        prior.kind === kind &&
        prior.cmd === cmd &&
        prior.pathsKey === pathsKey &&
        now - prior.at < 2000
      ) {
        shouldCount = false
      }
    }
    if (shouldCount) stats.checked++

    // 1. Hard credential leak guard
    if (cfg.blockSecrets && cmd.length >= 14 && SECRET_LEAK_RE.test(cmd)) {
      if (shouldCount) stats.secrets++
      return {
        hardDeny: true,
        reason:
          '[BotStack · Boundary Discipline] Blocked command containing an inline API token or private key. Store secrets in Kettu Secret Settings instead.',
      }
    }

    // 2. Destructive command guard
    if (cfg.blockDestructive && cmd && DESTRUCTIVE_CMD_RE.test(cmd)) {
      if (shouldCount) stats.destructive++
      return {
        hardDeny: cfg.strictMode,
        reason:
          '[BotStack · Execution Guard] Destructive Git/filesystem command detected (' +
          tool +
          '). Confirm explicit human authorization.',
      }
    }

    // 3. Test integrity guard (Test Behavior, Not Implementation)
    const isVerifySession = verifySessions.has(sessionId)
    if (cfg.protectTests || isVerifySession) {
      const mutatesViaTool = kind === 'edit' || kind === 'delete' || kind === 'move' || EDIT_TOOL_RE.test(tool)
      const shellWriteHit = (kind === 'execute' || !!cmd) ? inspectShellPathWrites(cmd, TEST_FILE_RE) : null
      const hitsTestPath =
        (mutatesViaTool && paths.some((p) => TEST_FILE_RE.test(p))) || shellWriteHit !== null
      if (hitsTestPath) {
        if (shouldCount) stats.testTamper++
        return {
          hardDeny: cfg.strictMode || isVerifySession,
          reason:
            '[BotStack · Test Behavior, Not Implementation] Modifying test files is blocked' +
            (isVerifySession ? ' during a verification-only session.' : ' while protectTests is active.'),
        }
      }
    }

    // 3b. Opt-in Shift-Left lint/type suppression & test.skip injection guard
    if (cfg.guardSuppressions && cmd) {
      const supHit = inspectSuppressionWrite(cmd)
      if (supHit) {
        if (shouldCount) stats.suppressions++
        return {
          hardDeny: cfg.strictMode,
          reason:
            '[BotStack · Shift Left] Shell write injecting "' +
            supHit +
            '" detected. Fix the underlying type/lint/test invariant instead of suppressing it.',
        }
      }
    }

    // 4. Pre-compiled Policy DFA check (command + active session model/effort)
    const sessionHeader =
      (session?.model ? '--model=' + session.model + '\n' : '') +
      (session?.effort ? '--effort=' + session.effort + '\n' : '')
    const policyViolations = lintWithCompiledPolicy(sessionHeader + cmd, cfg.policy)
    if (policyViolations.length > 0) {
      if (shouldCount) stats.policy++
      const first = policyViolations[0]
      return {
        hardDeny: cfg.strictMode,
        reason:
          '[BotStack · Policy Guard] Disallowed ' +
          first.code +
          ' "' +
          first.match +
          '" matched workspace policy rules.',
      }
    }

    // 5. Sliding-window identical tool-call loop breaker
    // In Kettu, non-execute requests have command=null and omit ranged read offsets / edit hunks / search queries.
    const hasCmd = cmd.trim().length > 0
    const hasInlineTitleDetail = /\s/.test(tool.trim())
    const skipUnparameterized =
      !hasCmd && (kind === 'think' || (paths.length === 0 && !hasInlineTitleDetail))
    if (shouldCount && !skipUnparameterized) {
      const effectiveLimit =
        !hasCmd && !hasInlineTitleDetail && (kind === 'read' || kind === 'edit')
          ? Math.max(cfg.loopLimit * 3, 12)
          : cfg.loopLimit
      const prev = recentCalls.get(sessionId)
      const inWindow =
        !!prev &&
        prev.sig === sig &&
        prev.tool === tool &&
        prev.kind === kind &&
        prev.cmd === cmd &&
        prev.pathsKey === pathsKey &&
        now - prev.at < 30000
      const count = inWindow ? prev.count + 1 : 1
      lruSet(
        recentCalls,
        sessionId,
        { sig, tool, kind, cmd, pathsKey, count, at: inWindow ? prev.at : now },
        256,
      )
      if (count >= effectiveLimit) {
        stats.loops++
        return {
          hardDeny: cfg.strictMode,
          reason:
            '[BotStack · Attack the Premise] Identical tool call repeated ' +
            count +
            ' times within 30s. Stop retrying and inspect the underlying failure assumption.',
        }
      }
    }

    return null
  }

  kettu.on('session.beforeTool', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await inspectToolRequest(String(sessionId || ''), session, request, 'beforeTool')
    if (!hit) return
    const now = Date.now()
    if (now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call(
        'status.set',
        'exec-guard: loops=' + stats.loops + ' · blocked=' + (stats.secrets + stats.destructive + stats.testTamper + stats.policy),
      )
    }
    return hit.hardDeny ? { deny: hit.reason } : { ask: hit.reason }
  })

  kettu.on('session.permissionRequested', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await inspectToolRequest(String(sessionId || ''), session, request, 'permissionRequested')
    if (hit && hit.hardDeny) return { deny: hit.reason }
  })

  exports.lintPolicy = async (/** @type {{ text: string }} */ args) => {
    const cfg = await syncSettings()
    const violations = lintWithCompiledPolicy(String(args?.text || ''), cfg.policy)
    return { ok: violations.length === 0, violations }
  }

  exports.inspectSuppression = (/** @type {{ command: string }} */ args) => ({
    match: inspectSuppressionWrite(String(args?.command || '')),
  })

  exports.guardStats = () => ({ ...stats })

  exports.lineage = () => ({
    module: 'botstack-execution-guard',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['execution-guard'],
  })
})()
