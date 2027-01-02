// @ts-check
/// <reference types="@kettuai/plugin-api" />
// BotStack · No-Prose & Memory Diet (botstack-prose-diet v1.1.0)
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

  const EXPIRY_RE = /(?:expires?|until|截至|过期)\s*[:：]?\s*(\d{4}-\d\d-\d\d)/
  /** @type {readonly (readonly [string, boolean])[]} */
  const DIRECTIVE_PREFIXES = Object.freeze([
    ['never ', true],
    ['must not ', true],
    ['do not ', true],
    ["don't ", true],
    ['must ', false],
    ['always ', false],
    ['禁止', true],
    ['不得', true],
    ['严禁', true],
    ['必须', false],
    ['务必', false],
  ])

  const NON_ASCII_RE = /[^\x00-\x7f]/
  const TOKEN_ASSIGN_PRE_RE = /^token["']?\s*[:=]/

  /**
   * SIMD `indexOf` necessary-condition prefilter for `SECRET_LEAK_RE` on lowercased documents.
   * Avoids running backtracking NFA regexes across prose that merely mentions "150k-token" or "cache key".
   * @param {string} lowerDoc
   * @returns {boolean}
   */
  function mayContainSecret(lowerDoc) {
    if (
      lowerDoc.indexOf('sk-') >= 0 ||
      lowerDoc.indexOf('akia') >= 0 ||
      lowerDoc.indexOf('private key') >= 0 ||
      lowerDoc.indexOf('secret') >= 0 ||
      lowerDoc.indexOf('password') >= 0 ||
      lowerDoc.indexOf('api') >= 0 ||
      lowerDoc.indexOf('xox') >= 0 ||
      lowerDoc.indexOf('bearer ') >= 0 ||
      lowerDoc.indexOf('bearer\t') >= 0 ||
      (lowerDoc.indexOf('_') >= 0 &&
        (lowerDoc.indexOf('ghp_') >= 0 ||
          lowerDoc.indexOf('gho_') >= 0 ||
          lowerDoc.indexOf('ghu_') >= 0 ||
          lowerDoc.indexOf('ghs_') >= 0 ||
          lowerDoc.indexOf('ghr_') >= 0 ||
          lowerDoc.indexOf('github_pat_') >= 0))
    ) {
      return true
    }
    let ti = lowerDoc.indexOf('token')
    while (ti >= 0) {
      if (TOKEN_ASSIGN_PRE_RE.test(lowerDoc.slice(ti, ti + 12))) return true
      ti = lowerDoc.indexOf('token', ti + 5)
    }
    return false
  }

  /**
   * Strips balanced leading Markdown emphasis/code markers (`**Must not** `, `__Do not__ `,
   * `**禁止**运行`, `` `never` ``, or whole-line `**Never skip tests**`) without lookbehinds.
   * @param {string} s
   * @param {boolean} nonAscii
   * @returns {string}
   */
  function stripInlineEmphasis(s, nonAscii) {
    let out = s.replace(/^([*`_]{1,3})([a-zA-Z']+(?:\s+[a-zA-Z']+)?)(\1)(?=\s)/, '$2')
    if (nonAscii && out === s) {
      out = s.replace(/^([*`_]{1,3})([\u4e00-\u9fff]{2,4})(\1)/, '$2')
    }
    if (out === s) {
      out = s.replace(/^([*`_]{1,3})([^*`_]+)\1$/, '$2')
    }
    return out
  }

  const PROSE_RING_CAP = 8
  /** @type {Array<{ len: number, mid: number, text: string, name: string, budget: number, day: number, value: any } | null>} */
  const PROSE_RING = [null, null, null, null, null, null, null, null]
  /** @type {Map<string, boolean>} */
  const PROSE_SEEN = new Map()
  let proseRingCursor = 0
  let mruProseText = ''
  let mruProseName = ''
  let mruProseBudget = -1
  let mruProseDay = -1
  /** @type {any} */
  let mruProseValue = null

  /**
   * Fast char-code pre-filtered No-Prose / Brainmaxxing auditor for bot SOUL.md, MEMORY.md, AGENTS.md.
   * Embodies poteto's pstack `no-prose` & `brainmaxxing` (reflect vs meditate): identifies leaks,
   * private paths, expired rules, duplicates, opposite-polarity conflicts, and mechanical rules
   * convertible to guards, without ever auto-deleting judgment memories.
   * @param {string} text
   * @param {string} [name]
   * @param {number} [budgetBytes]
   * @param {number} [now]
   */
  function proseDietAudit(text, name = 'MEMORY.md', budgetBytes = 32768, now = Date.now()) {
    if (typeof text !== 'string') throw new Error('Expected markdown text string')
    const day = Math.floor(now / 86400000)
    if (
      mruProseValue !== null &&
      text === mruProseText &&
      name === mruProseName &&
      budgetBytes === mruProseBudget &&
      day === mruProseDay
    ) {
      return mruProseValue
    }
    const len = text.length
    const mid = len > 0 ? text.charCodeAt(len >>> 1) : 0
    for (let r = 0; r < PROSE_RING_CAP; r++) {
      const slot = PROSE_RING[r]
      if (
        slot !== null &&
        slot.len === len &&
        slot.mid === mid &&
        slot.budget === budgetBytes &&
        slot.day === day &&
        slot.name === name &&
        slot.text === text
      ) {
        mruProseText = text
        mruProseName = name
        mruProseBudget = budgetBytes
        mruProseDay = day
        mruProseValue = slot.value
        return slot.value
      }
    }

    const nonAscii = NON_ASCII_RE.test(text)
    const bytes = nonAscii ? utf8Bytes(text) : len
    const lowerDoc = text.toLowerCase()
    const docHasSecret =
      len >= 14 && mayContainSecret(lowerDoc) && SECRET_LEAK_RE.test(text)
    const docHasPath =
      (lowerDoc.indexOf('/users/') >= 0 ||
        lowerDoc.indexOf('/home/') >= 0 ||
        lowerDoc.indexOf(':\\users\\') >= 0) &&
      PRIVATE_PATH_RE.test(text)
    const docHasExpiry =
      text.indexOf('-') >= 0 &&
      (lowerDoc.indexOf('until') >= 0 ||
        lowerDoc.indexOf('expire') >= 0 ||
        (nonAscii && (text.indexOf('截至') >= 0 || text.indexOf('过期') >= 0))) &&
      EXPIRY_RE.test(lowerDoc)

    const seen = PROSE_SEEN
    seen.clear()
    const counts = {
      duplicate: 0,
      conflict: 0,
      expired: 0,
      secret: 0,
      path: 0,
      mechanical: 0,
      judgment: 0,
    }
    /** @type {string[]} */
    const findings = []
    /**
     * @param {keyof typeof counts} key
     * @param {number} ln
     * @param {string} action
     */
    const flag = (key, ln, action) => {
      counts[key]++
      if (findings.length < 24) findings.push(name + ' L' + ln + ' · ' + action)
    }
    let start = 0
    let lineNo = 0

    while (start <= len) {
      let end = text.indexOf('\n', start)
      if (end < 0) end = len
      const rawEnd = end > start && text.charCodeAt(end - 1) === 13 ? end - 1 : end
      const lineStart = start
      lineNo++
      start = end + 1

      // Fast strip leading markdown bullets, headings, numbered lists (`1. ` / `2) `), and checkboxes (`[ ]` / `[x]`) without regex
      let p = lineStart
      let isHeading = false
      while (p < rawEnd) {
        const ch = text.charCodeAt(p)
        if (ch === 35) {
          isHeading = true
          p++
        } else if (ch === 32 || ch === 9 || ch === 62 || ch === 45) {
          p++
        } else if (ch === 42 && p + 1 < rawEnd && (text.charCodeAt(p + 1) === 32 || text.charCodeAt(p + 1) === 9)) {
          p += 2
        } else if (ch >= 48 && ch <= 57) {
          let qn = p + 1
          while (qn < rawEnd && text.charCodeAt(qn) >= 48 && text.charCodeAt(qn) <= 57) qn++
          if (qn < rawEnd && (text.charCodeAt(qn) === 46 || text.charCodeAt(qn) === 41) && qn + 1 < rawEnd && (text.charCodeAt(qn + 1) === 32 || text.charCodeAt(qn + 1) === 9)) {
            p = qn + 2
          } else {
            break
          }
        } else if (
          ch === 91 &&
          p + 3 < rawEnd &&
          (text.charCodeAt(p + 1) === 32 || text.charCodeAt(p + 1) === 120 || text.charCodeAt(p + 1) === 88) &&
          text.charCodeAt(p + 2) === 93 &&
          (text.charCodeAt(p + 3) === 32 || text.charCodeAt(p + 3) === 9)
        ) {
          p += 4
        } else {
          break
        }
      }
      let q = rawEnd
      while (q > p && text.charCodeAt(q - 1) <= 32) q--
      if (p >= q) continue

      if (docHasSecret && rawEnd - lineStart >= 14) {
        const raw = text.slice(lineStart, rawEnd)
        if (SECRET_LEAK_RE.test(raw)) {
          flag('secret', lineNo, 'Redact credential and rotate if genuine')
          continue
        }
      }

      if (docHasPath) {
        const raw = text.slice(lineStart, rawEnd)
        if (PRIVATE_PATH_RE.test(raw)) {
          flag('path', lineNo, 'Replace machine-private path with workspace variable')
        }
      }

      let lower
      if (!nonAscii) {
        lower = lowerDoc.slice(p, q)
        const firstCh = lower.charCodeAt(0)
        if (firstCh === 42 || firstCh === 96 || firstCh === 95) {
          lower = stripInlineEmphasis(lower, false)
        }
      } else {
        let trimmed = text.slice(p, q)
        const firstCh = trimmed.charCodeAt(0)
        if (firstCh === 42 || firstCh === 96 || firstCh === 95) {
          trimmed = stripInlineEmphasis(trimmed, true)
        }
        lower = trimmed.toLowerCase()
      }

      let isExpired = false
      if (docHasExpiry && lower.indexOf('-') >= 0) {
        const exp = EXPIRY_RE.exec(lower)
        if (exp && Date.parse(exp[1] + 'T23:59:59Z') < now) {
          isExpired = true
          flag('expired', lineNo, 'Review expired temporary directive (' + exp[1] + ')')
        }
      }

      // First-char dispatched prefix scan for directive polarity
      let prefLen = 0
      let isNeg = false
      const lc0 = lower.charCodeAt(0)
      if (lc0 === 110) {
        if (lower.startsWith('never ')) {
          prefLen = 6
          isNeg = true
        }
      } else if (lc0 === 109) {
        if (lower.startsWith('must not ')) {
          prefLen = 9
          isNeg = true
        } else if (lower.startsWith('must ')) {
          prefLen = 5
        }
      } else if (lc0 === 100) {
        if (lower.startsWith('do not ')) {
          prefLen = 7
          isNeg = true
        } else if (lower.startsWith("don't ")) {
          prefLen = 6
          isNeg = true
        }
      } else if (lc0 === 97) {
        if (lower.startsWith('always ')) {
          prefLen = 7
        }
      } else if (lc0 >= 0x4e00) {
        if (lower.startsWith('禁止') || lower.startsWith('不得') || lower.startsWith('严禁')) {
          prefLen = 2
          isNeg = true
        } else if (lower.startsWith('必须') || lower.startsWith('务必')) {
          prefLen = 2
        }
      }

      const coreKey = prefLen > 0 ? lower.slice(prefLen).trim() : lower
      if (coreKey.length >= 4) {
        const prev = seen.get(coreKey)
        if (prev !== undefined) {
          if (prev === isNeg) flag('duplicate', lineNo, 'Duplicate directive; keep decision in one place')
          else flag('conflict', lineNo, 'Conflicting polarity (MUST vs NEVER); reconcile directive')
        } else {
          seen.set(coreKey, isNeg)
        }
      }

      if (prefLen > 0) {
        counts.mechanical++
        if (findings.length < 24) {
          const hint =
            lower.indexOf('poll') >= 0 || lower.indexOf('schedule') >= 0 || (nonAscii && (lower.indexOf('定时') >= 0 || lower.indexOf('轮询') >= 0))
              ? 'Gate schedule with deterministic precheck'
              : lower.indexOf('test') >= 0 || lower.indexOf('assert') >= 0 || (nonAscii && (lower.indexOf('测试') >= 0 || lower.indexOf('验证') >= 0))
                ? 'Encode into automated negative-control test'
                : 'Move mechanical rule into execution-guard hook'
          findings.push(name + ' L' + lineNo + ' · ' + hint)
        }
      } else if (!isHeading && !isExpired) {
        counts.judgment++
      }
    }

    const over = bytes > budgetBytes
    let score = 100
    if (over) score -= 20
    if (counts.secret > 0) score -= 35
    if (counts.conflict > 0) score -= Math.min(25, counts.conflict * 10)
    if (counts.duplicate > 0) score -= Math.min(15, counts.duplicate * 3)
    if (counts.expired > 0) score -= Math.min(10, counts.expired * 5)
    if (counts.path > 0) score -= Math.min(10, counts.path * 5)
    score = Math.max(0, score)

    const value = {
      origin: 'poteto/pstack (no-prose) + poteto/brainmaxxing',
      name,
      bytes,
      budgetBytes,
      over,
      utilizationPct: Math.round((bytes / budgetBytes) * 1000) / 10,
      score,
      autoDelete: false,
      counts,
      findings,
      guidance:
        'Encode mechanical rules into structural hooks/tests; retain high-impact judgment notes unless blinded ablation proves >=2pt gain.',
    }
    seen.clear()
    PROSE_RING[proseRingCursor] = { len, mid, text, name, budget: budgetBytes, day, value }
    proseRingCursor = (proseRingCursor + 1) & 7
    mruProseText = text
    mruProseName = name
    mruProseBudget = budgetBytes
    mruProseDay = day
    mruProseValue = value
    return value
  }

  const BOT_PROSE_FILE_RE = /(?:^|[\\/])(?:SOUL|MEMORY|ROLE|AGENTS|CLAUDE|SKILL)\.md$/i

  const WORKAROUND_COMMENT_RE =
    /\b(?:workaround|temp(?:orary)?\s+(?:fix|hack|patch)|band-?aid|hacky?|kludge|fixme|todo:\s*(?:remove|clean|delete|fix\s+later)|do\s+not\s+touch)\b|临时(?:绕过|补丁|修复|方案)|权宜之计|先凑合/i
  const LINT_SUPPRESS_COMMENT_RE =
    /(?:@ts-ignore\b|@ts-nocheck\b|@ts-expect-error(?!\s+\S)|eslint-disable(?:-next-line|-line)?\b|biome-ignore\b|#\s*(?:type:\s*ignore|noqa)\b|#\[allow\(|\/\/\s*nolint\b)/i
  const PRESERVED_DOC_COMMENT_RE =
    /(?:@[a-zA-Z]+\b|^\/\/\/\s*<reference\b|copyright\b|spdx-license-identifier\b|license\b|\binvariant\b|\brfc\s*\d+|\bsafety\s*:|\bwhy\s*:)/i
  const COMMENTED_CODE_RE =
    /^(?:const|let|var|function|return|if|else|for|while|import|export|class|def|elif|except|pub\s+fn|fn)\b|[;{}]\s*$/
  const AI_SLOP_PHRASES = Object.freeze([
    'delve into',
    'it is important to note',
    "it's important to note",
    'rich tapestry',
    'testament to',
    'seamless integration',
    'robust and scalable',
    'in conclusion,',
    'leveraging cutting-edge',
    'game-changer',
    '值得一提的是',
    '总而言之',
    '毋庸置疑',
    '全方位赋能',
    '抓手与闭环',
  ])

  /**
   * Audits code/diff/markdown text for viral workaround comments, lint/type suppressions,
   * commented-out dead code, and AI prose slop per poteto's `/no-comments` (Comment Sicko) & `/unslop`.
   * @param {string} text
   * @param {string} [name]
   */
  function codeCommentAudit(text, name = 'source.ts') {
    if (typeof text !== 'string') throw new Error('Expected source or markdown text string')
    const lines = text.split(/\r?\n/)
    const counts = {
      workaround: 0,
      suppression: 0,
      deadCode: 0,
      redundant: 0,
      preservedDoc: 0,
      aiSlop: 0,
    }
    /** @type {Array<{ line: number, category: string, snippet: string, action: string }>} */
    const findings = []
    const pushFinding = (/** @type {number} */ line, /** @type {string} */ category, /** @type {string} */ raw, /** @type {string} */ action) => {
      if (findings.length < 32) {
        findings.push({
          line,
          category,
          snippet: raw.trim().slice(0, 100),
          action,
        })
      }
    }

    let inBlockComment = false
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i]
      const trimmed = rawLine.trim()
      if (!trimmed) continue
      const lowerLine = trimmed.toLowerCase()

      for (let s = 0; s < AI_SLOP_PHRASES.length; s++) {
        if (lowerLine.indexOf(AI_SLOP_PHRASES[s]) >= 0) {
          counts.aiSlop++
          pushFinding(
            i + 1,
            'ai-slop',
            trimmed,
            'Unslop AI filler ("' + AI_SLOP_PHRASES[s] + '"); state the concrete fact directly',
          )
          break
        }
      }

      let commentBody = ''
      if (inBlockComment) {
        const closeIdx = trimmed.indexOf('*/')
        if (closeIdx >= 0) {
          commentBody = trimmed.slice(0, closeIdx).replace(/^\*\s?/, '').trim()
          inBlockComment = false
        } else {
          commentBody = trimmed.replace(/^\*\s?/, '').trim()
        }
      } else if (trimmed.startsWith('//')) {
        commentBody = trimmed.replace(/^\/+\s?/, '').trim()
      } else if (trimmed.startsWith('/*')) {
        const closeIdx = trimmed.indexOf('*/', 2)
        if (closeIdx >= 0) {
          commentBody = trimmed.slice(2, closeIdx).replace(/^\*\s?/, '').trim()
        } else {
          inBlockComment = true
          commentBody = trimmed.slice(2).replace(/^\*\s?/, '').trim()
        }
      } else if (trimmed.startsWith('#') && !trimmed.startsWith('#!') && !/\.md$/i.test(name)) {
        commentBody = trimmed.slice(1).trim()
      } else {
        // Check trailing inline suppression or workaround comment after code
        const slIdx = trimmed.indexOf('//')
        const pyIdx = slIdx < 0 && !/\.md$/i.test(name) ? trimmed.indexOf(' # ') : -1
        const cIdx = slIdx >= 0 ? slIdx : pyIdx
        if (cIdx > 0) {
          commentBody = trimmed.slice(cIdx + 2).trim()
        }
      }

      if (!commentBody) continue

      if (LINT_SUPPRESS_COMMENT_RE.test(trimmed)) {
        counts.suppression++
        pushFinding(
          i + 1,
          'suppression',
          trimmed,
          'Shift left: fix underlying type/lint invariant instead of suppressing the checker',
        )
        continue
      }
      if (PRESERVED_DOC_COMMENT_RE.test(trimmed) || PRESERVED_DOC_COMMENT_RE.test(commentBody)) {
        counts.preservedDoc++
        continue
      }
      if (WORKAROUND_COMMENT_RE.test(commentBody)) {
        counts.workaround++
        pushFinding(
          i + 1,
          'workaround',
          trimmed,
          'Agents copy workaround excuses like weeds: fix root cause or encode a structural lint/type guard',
        )
        continue
      }
      if (COMMENTED_CODE_RE.test(commentBody)) {
        counts.deadCode++
        pushFinding(
          i + 1,
          'dead-code',
          trimmed,
          'Delete commented-out code (Git history already preserves it)',
        )
        continue
      }
      if (
        /^(?:increment|decrement|return|set|get|loop|call|assign|initialize|init|check if)\s+\w+/i.test(
          commentBody,
        ) &&
        commentBody.length <= 64
      ) {
        counts.redundant++
        pushFinding(
          i + 1,
          'redundant',
          trimmed,
          'Delete comment that merely restates the next line of code (/no-comments)',
        )
      }
    }

    const actionable =
      counts.workaround + counts.suppression + counts.deadCode + counts.redundant + counts.aiSlop
    return {
      origin: 'poteto/pstack (/no-comments · Comment Sicko · /unslop)',
      name,
      clean: actionable === 0,
      actionableCount: actionable,
      counts,
      findings,
      guidance:
        'Delete comments that restate code or excuse temporary hacks; turn claimed constraints into types, lints, or tests.',
    }
  }


  let auditsRun = 0
  let protectedWrites = 0
  let lastStatusAt = -Infinity

  async function syncSettings() {
    const [enabled, sessionScope, proseBudgetBytes, guardMemoryWrites, strictMode] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'proseBudgetBytes'),
      kettu.call('settings.get', 'guardMemoryWrites'),
      kettu.call('settings.get', 'strictMode'),
    ])
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      proseBudgetBytes:
        typeof proseBudgetBytes === 'number' && proseBudgetBytes >= 1024 ? proseBudgetBytes : 32768,
      guardMemoryWrites: guardMemoryWrites !== false,
      strictMode: strictMode === true,
    }
  }

  /** @param {unknown} raw @param {number} fallback @returns {number} */
  function validBudget(raw, fallback) {
    if (raw === undefined || raw === null) return fallback
    const n = Number(raw)
    if (!Number.isInteger(n) || n < 1024 || n > 262144) {
      throw new Error('budgetBytes must be an integer between 1024 and 262144')
    }
    return n
  }

  /**
   * @param {import('@kettuai/plugin-api').SessionInfo | undefined} session
   * @param {{ tool?: string, kind?: string, command?: string | null, paths?: string[] } | undefined} request
   * @param {boolean} countHit
   */
  async function checkProseMutation(session, request, countHit) {
    if (!request || typeof request !== 'object') return null
    const cfg = await syncSettings()
    if (!cfg.enabled || !cfg.guardMemoryWrites || !matchesSessionScope(session?.origin, cfg.sessionScope)) {
      return null
    }
    const cmd = typeof request.command === 'string' ? request.command : ''
    const paths = Array.isArray(request.paths) ? request.paths : []
    const shellHit = cmd ? inspectShellPathWrites(cmd, BOT_PROSE_FILE_RE) : null
    const touchesProsePath = paths.some((p) => BOT_PROSE_FILE_RE.test(p)) || shellHit !== null
    if (!touchesProsePath) return null

    if (cmd.length >= 14 && SECRET_LEAK_RE.test(cmd)) {
      if (countHit) protectedWrites++
      return {
        hardDeny: true,
        reason:
          '[BotStack · No-Prose Guard] Blocked writing a suspected credential into Bot instruction/memory Markdown.',
      }
    }
    if (shellHit && shellHit.kind === 'overwrite') {
      if (countHit) protectedWrites++
      return {
        hardDeny: cfg.strictMode,
        reason:
          '[BotStack · Brainmaxxing / Meditate] Destructive overwrite/removal of Bot SOUL/MEMORY/AGENTS detected. Preview diffs and preserve high-impact judgment notes before pruning.',
      }
    }
    return null
  }

  kettu.on('session.beforeTool', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const hit = await checkProseMutation(payload.session, payload.request, true)
    if (!hit) return
    const now = Date.now()
    if (now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call('status.set', 'prose-diet: audits=' + auditsRun + ' · guarded=' + protectedWrites)
    }
    return hit.hardDeny ? { deny: hit.reason } : { ask: hit.reason }
  })

  kettu.on('session.permissionRequested', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const hit = await checkProseMutation(payload.session, payload.request, false)
    if (hit && hit.hardDeny) return { deny: hit.reason }
  })

  exports.prose_diet_audit = async (
    /** @type {{ text: string, name?: string, budgetBytes?: number }} */ args,
  ) => {
    const cfg = await syncSettings()
    const now = Date.now()
    const budget = validBudget(args?.budgetBytes, cfg.proseBudgetBytes)
    const report = proseDietAudit(args?.text, args?.name || 'MEMORY.md', budget, now)
    auditsRun++
    if (auditsRun === 1 || now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call(
        'status.set',
        'prose-diet: ' + report.name + ' ' + report.bytes + 'B (score ' + report.score + ')',
      )
    }
    return report
  }

  exports.auditProse = async (
    /** @type {{ text: string, name?: string, budgetBytes?: number }} */ args,
  ) => {
    const cfg = await syncSettings()
    const budget = validBudget(args?.budgetBytes, cfg.proseBudgetBytes)
    return proseDietAudit(args?.text, args?.name || 'MEMORY.md', budget, Date.now())
  }

  exports.code_comment_audit = async (/** @type {{ text: string, name?: string }} */ args) =>
    codeCommentAudit(args?.text, args?.name || 'source.ts')

  exports.auditComments = (/** @type {{ text: string, name?: string }} */ args) =>
    codeCommentAudit(args?.text, args?.name || 'source.ts')

  exports.lineage = () => ({
    module: 'botstack-prose-diet',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['prose-diet'],
  })
})()
