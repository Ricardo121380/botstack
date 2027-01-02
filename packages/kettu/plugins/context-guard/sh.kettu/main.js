// @ts-check
/// <reference types="@kettuai/plugin-api" />
// BotStack · Context & Ketchup Guard (botstack-context-guard v1.1.0)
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

  const EXEMPT_MEDIA_RE =
    /(?:publish\/[^\s'"]*\/(?:candidates|covers)\/|cover_(?:4x3|16x9|3x4)_|assets\/brand\/|[\\/]library[\\/])/i
  const DIRECT_IMAGE_TOOL_RE = /(?:view_image|read_file|view_file|open_image|read_media)/i
  const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp)$/i
  const SHELL_TOOL_RE = /bash|shell|exec|terminal|command/i

  const NON_DISPATCH_BIN_RE =
    /^(?:gh|glab|hub|tea|git|curl|wget|http|xh|jq|mocha|vitest|jest|pytest)(?:\.exe)?$/i
  const AGENT_DISPATCH_BIN_RE =
    /^(?:kettu|orca(?:-dev|-ide)?|claude(?:-code)?|codex|gemini|pi|rex|agent|bot|botstack|\$(?:\{)?(?:orca|orca_cli_command|kettu)(?:\})?)(?:\.exe)?$/i
  const DISPATCH_SUBCMD_RE =
    /^(?:dispatch|handoff|orchestration|send|reply|delegate|spawn|launch|subagent|task-create|task-update|worktree)$/i

  /**
   * Inspects shell CLI dispatches for oversized inline --prompt / --body / --spec handoffs.
   * Excludes VCS/HTTP tools (such as `gh pr create --body`) so normal PR/issue creation never false-positives.
   * @param {string} cmd
   * @returns {{ flag: string, bytes: number } | null}
   */
  function inspectInlineDispatch(cmd) {
    if (!cmd || (cmd.indexOf('--prompt') < 0 && cmd.indexOf('--body') < 0 && cmd.indexOf('--spec') < 0)) {
      return null
    }
    /** @type {{ flag: string, bytes: number } | null} */
    let best = null
    const flags = ['--prompt', '--body', '--spec']
    for (const seg of tokenizeShell(cmd)) {
      let i = 0
      while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) i++
      if (i >= seg.length) continue
      while (i < seg.length && /^(?:env|command|nohup|time)$/.test(seg[i])) {
        i++
        while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) i++
      }
      if (i >= seg.length) continue
      const rawBin = seg[i]
      const slash = Math.max(rawBin.lastIndexOf('/'), rawBin.lastIndexOf('\\'))
      const bin = (slash >= 0 ? rawBin.slice(slash + 1) : rawBin).toLowerCase()
      if (NON_DISPATCH_BIN_RE.test(bin)) continue
      const isAgentCmd =
        AGENT_DISPATCH_BIN_RE.test(bin) ||
        (i + 1 < seg.length && DISPATCH_SUBCMD_RE.test(seg[i + 1])) ||
        (i + 2 < seg.length && DISPATCH_SUBCMD_RE.test(seg[i + 2]))
      for (let j = i + 1; j < seg.length; j++) {
        const arg = seg[j]
        let flag = ''
        let val = ''
        let matched = false
        if (arg === '--prompt' || (isAgentCmd && (arg === '--body' || arg === '--spec'))) {
          if (j + 1 < seg.length) {
            flag = arg
            val = seg[++j]
            matched = true
          }
        } else {
          for (let f = 0; f < flags.length; f++) {
            if (!isAgentCmd && flags[f] !== '--prompt') continue
            const prefix = flags[f] + '='
            if (arg.startsWith(prefix)) {
              flag = flags[f]
              val = arg.slice(prefix.length)
              matched = true
              break
            }
          }
        }
        if (!matched) continue
        const bytes = utf8Bytes(val)
        if (!best || bytes > best.bytes) best = { flag, bytes }
      }
    }
    return best
  }

  /**
   * Detects lossless PNG reads and multimodal image bursts that trigger >150k TTFT cache cliffs.
   * @param {string} tool
   * @param {string} kind
   * @param {string | null} command
   * @param {readonly string[]} paths
   * @returns {{ kind: 'png' | 'image', count: number, reason?: string } | null}
   */
  function inspectMediaBloat(tool, kind, command, paths) {
    const cmd = command || ''
    if (cmd && /\bALLOW_REVIEW_(?:PNG|MEDIA)=1\b/.test(cmd)) return null
    if (paths && paths.length > 0 && (kind === 'read' || DIRECT_IMAGE_TOOL_RE.test(tool))) {
      let imgCount = 0
      let nonExemptPng = false
      for (let i = 0; i < paths.length; i++) {
        const p = paths[i]
        if (!p || !IMAGE_EXT_RE.test(p)) continue
        imgCount++
        if (/\.png$/i.test(p) && !EXEMPT_MEDIA_RE.test(p)) nonExemptPng = true
      }
      if (nonExemptPng) {
        return {
          kind: 'png',
          count: imgCount,
          reason:
            '[BotStack · Guard the Context Window] Lossless .png read detected. Convert review screenshots to compressed JPEG/WebP (<=1600px) or delegate bulk visual QA to a subagent returning text.',
        }
      }
      if (imgCount > 0) return { kind: 'image', count: imgCount }
    }
    if (cmd && (kind === 'execute' || SHELL_TOOL_RE.test(tool))) {
      if (cmd.indexOf('make_review_img') >= 0) return null
      if (cmd.indexOf('view_image') < 0 && cmd.indexOf('data:image/') < 0) return null
      const direct = (cmd.match(/\bview_image\s*\(|data:image\/(?:png|jpe?g|webp)/gi) || []).length
      if (direct === 0) return null
      const hasPng =
        /data:image\/png/i.test(cmd) || (/\.png\b/i.test(cmd) && !EXEMPT_MEDIA_RE.test(cmd))
      if (hasPng) {
        return {
          kind: 'png',
          count: direct,
          reason:
            '[BotStack · Guard the Context Window] Inline lossless PNG inspection detected. Pack to compressed JPEG (<=1600px) to avoid prompt-cache TTFT cliffs.',
        }
      }
      return { kind: 'image', count: direct }
    }
    return null
  }

  /**
   * Builds poteto's ketchup front-desk handoff checkpoint advisory when context pressure spikes.
   * @param {'prepare' | 'handoff' | 'cliff'} level
   * @param {number} tokens
   * @param {number} budgetBytes
   * @returns {string}
   */
  function buildKetchupAdvisory(level, tokens, budgetBytes) {
    const k = Math.round(tokens / 1000) + 'k'
    if (level === 'cliff') {
      return (
        '[BotStack · poteto/ketchup] Compaction drop detected (post-cliff ' +
        k +
        ' tokens). Verify locked constraints before continuing, and summarize open blockers in <=' +
        budgetBytes +
        ' B (Decision, Owner, Evidence Gap, Next Safe Action).'
      )
    }
    if (level === 'handoff') {
      return (
        '[BotStack · poteto/ketchup] Context reached ' +
        k +
        ' tokens (handoff threshold). Finish current atomic check and emit a <=' +
        budgetBytes +
        ' B delta handoff: Goal | Locks | Verified Evidence | Open Risk | Next Probe | Stop Condition.'
      )
    }
    return (
      '[BotStack · poteto/ketchup] Context at ' +
      k +
      ' tokens (prepare threshold). Avoid bulk file/image dumps; prepare a <=' +
      budgetBytes +
      ' B checkpoint after this step.'
    )
  }


  /**
   * @typedef {{
   *   lastTokens: number,
   *   peakTokens: number,
   *   cliffs: number,
   *   level: 'ok' | 'prepare' | 'handoff',
   *   pendingAdvisory: 'prepare' | 'handoff' | 'cliff' | null,
   *   updatedAt: number
   * }} PressureEntry
   */
  /** @type {Map<string, PressureEntry>} */
  const sessions = new Map()
  /** @type {Map<string, { count: number, at: number }>} */
  const mediaWindows = new Map()
  let mediaAlerts = 0
  let handoffAlerts = 0
  let lastStatusAt = -Infinity

  async function syncSettings() {
    const [enabled, sessionScope, prepareTokens, handoffTokens, handoffBudgetBytes, mediaGuard, strictMode] =
      await Promise.all([
        kettu.call('settings.get', 'enabled'),
        kettu.call('settings.get', 'sessionScope'),
        kettu.call('settings.get', 'prepareTokens'),
        kettu.call('settings.get', 'handoffTokens'),
        kettu.call('settings.get', 'handoffBudgetBytes'),
        kettu.call('settings.get', 'mediaGuard'),
        kettu.call('settings.get', 'strictMode'),
      ])
    const rawPrep =
      typeof prepareTokens === 'number' && Number.isFinite(prepareTokens) && prepareTokens > 0
        ? prepareTokens
        : 250000
    const hand =
      typeof handoffTokens === 'number' && Number.isFinite(handoffTokens) && handoffTokens > 0
        ? handoffTokens
        : 350000
    const prep = Math.min(rawPrep, hand)
    const budget =
      typeof handoffBudgetBytes === 'number' && Number.isFinite(handoffBudgetBytes) && handoffBudgetBytes >= 400
        ? handoffBudgetBytes
        : 1600
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      prepareTokens: prep,
      handoffTokens: hand,
      handoffBudgetBytes: budget,
      mediaGuard: mediaGuard !== false,
      strictMode: strictMode === true,
    }
  }

  kettu.on('session.turnEnded', async (payload) => {
    if (!payload || typeof payload !== 'object' || !payload.session) return
    const { session, usage } = payload
    const cfg = await syncSettings()
    if (!cfg.enabled || session.archived || !matchesSessionScope(session.origin, cfg.sessionScope)) {
      return
    }
    const tokens = usage?.peakContextTokens
    if (typeof tokens !== 'number' || !Number.isSafeInteger(tokens) || tokens <= 0) return
    const prev = sessions.get(session.id)
    const cliff = !!prev && prev.lastTokens > 150000 && tokens < prev.lastTokens * 0.6
    const level =
      tokens >= cfg.handoffTokens ? 'handoff' : tokens >= cfg.prepareTokens ? 'prepare' : 'ok'
    /** @type {'prepare' | 'handoff' | 'cliff' | null} */
    let pendingAdvisory = prev?.pendingAdvisory || null
    if (cliff) pendingAdvisory = 'cliff'
    else if (level === 'handoff' && prev?.level !== 'handoff') pendingAdvisory = 'handoff'
    else if (level === 'prepare' && (!prev || prev.level === 'ok')) pendingAdvisory = 'prepare'

    const entry = {
      lastTokens: tokens,
      peakTokens: prev ? Math.max(prev.peakTokens, tokens) : tokens,
      cliffs: (prev?.cliffs || 0) + (cliff ? 1 : 0),
      level,
      pendingAdvisory,
      updatedAt: Date.now(),
    }
    lruSet(sessions, session.id, entry, 256)
    if (pendingAdvisory) {
      await kettu.call(
        'status.set',
        'context: ' + Math.round(tokens / 1000) + 'k (' + pendingAdvisory + ') · cliffs=' + entry.cliffs,
      )
    }
  })

  kettu.on('session.beforeSend', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, text } = payload
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) return
    /** @type {{ title: string, text: string }[]} */
    const attach = []
    const tracked = sessions.get(sessionId)
    if (tracked?.pendingAdvisory) {
      const kind = tracked.pendingAdvisory
      tracked.pendingAdvisory = null
      attach.push({
        title: 'ketchup · ' + kind,
        text: buildKetchupAdvisory(kind, tracked.lastTokens, cfg.handoffBudgetBytes),
      })
    }
    const isAutoOrigin =
      session?.origin === 'bot_main' ||
      session?.origin === 'bot_work' ||
      session?.origin === 'task' ||
      session?.origin === 'routine'
    if (isAutoOrigin && typeof text === 'string' && text.trim()) {
      const bytes = utf8Bytes(text)
      if (bytes > cfg.handoffBudgetBytes) {
        handoffAlerts++
        attach.push({
          title: 'context-guard · delta-budget',
          text:
            '[BotStack · Guard the Context Window] Outgoing Bot prompt is ' +
            bytes +
            ' B (budget <=' +
            cfg.handoffBudgetBytes +
            ' B). Prefer delta pointers over full history on subsequent handoffs.',
        })
      }
    }
    if (attach.length) return { attach }
  })

  /**
   * @param {string} sessionId
   * @param {import('@kettuai/plugin-api').SessionInfo | undefined} session
   * @param {{ tool?: string, kind?: string, command?: string | null, paths?: string[] } | undefined} request
   * @param {boolean} recordWindow
   */
  async function evaluateToolContext(sessionId, session, request, recordWindow) {
    if (!request || typeof request !== 'object') return null
    const tool = String(request.tool || '')
    const kind = String(request.kind || '')
    const cmd = typeof request.command === 'string' ? request.command : null
    const paths = Array.isArray(request.paths) ? request.paths : []
    // Fast pre-filter before IPC settings round-trip when neither shell command nor image path is present
    const dispatch = cmd ? inspectInlineDispatch(cmd) : null
    const media = inspectMediaBloat(tool, kind, cmd, paths)
    if (!dispatch && !media) return null
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) return null
    if (dispatch && dispatch.bytes > cfg.handoffBudgetBytes) {
      if (recordWindow) handoffAlerts++
      return {
        strict: cfg.strictMode,
        reason:
          '[BotStack · poteto/ketchup] Inline dispatch (' +
          dispatch.flag +
          ') is ' +
          dispatch.bytes +
          ' B, exceeding <=' +
          cfg.handoffBudgetBytes +
          ' B delta handoff budget. Shorten to Goal/Locks/Delta/Proof/Stop without dropping constraints.',
      }
    }
    if (cfg.mediaGuard && media) {
      if (media.kind === 'png' && media.reason) {
        if (recordWindow) mediaAlerts++
        return { strict: cfg.strictMode, reason: media.reason }
      }
      if (media.kind === 'image' && media.count > 0) {
        const now = Date.now()
        const prev = mediaWindows.get(sessionId)
        const inWindow = !!prev && now - prev.at < 600000
        const total = inWindow ? prev.count + media.count : media.count
        const windowStart = inWindow ? prev.at : now
        if (recordWindow) lruSet(mediaWindows, sessionId, { count: total, at: windowStart }, 256)
        if (media.count >= 5 || total >= 6) {
          if (recordWindow) mediaAlerts++
          return {
            strict: cfg.strictMode,
            reason:
              '[BotStack · Guard the Context Window] High-volume image burst (' +
              total +
              ' images in 10m). Pack into a single compressed JPEG contact sheet (<=1600px) or delegate to a subagent.',
          }
        }
      }
    }
    return null
  }

  kettu.on('session.beforeTool', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await evaluateToolContext(String(sessionId || ''), session, request, true)
    if (!hit) return
    const now = Date.now()
    if (now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call('status.set', 'context-guard: media=' + mediaAlerts + ' · handoff=' + handoffAlerts)
    }
    return hit.strict ? { deny: hit.reason } : { ask: hit.reason }
  })

  kettu.on('session.permissionRequested', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await evaluateToolContext(String(sessionId || ''), session, request, false)
    if (hit && hit.strict) return { deny: hit.reason }
  })

  exports.inspectMedia = (
    /** @type {{ tool: string, kind?: string, command?: string | null, paths?: string[] }} */ args,
  ) => inspectMediaBloat(args?.tool || '', args?.kind || '', args?.command ?? null, args?.paths || [])

  exports.inspectDispatch = (/** @type {{ command: string }} */ args) =>
    inspectInlineDispatch(args?.command || '')

  exports.sessionPressure = (/** @type {{ sessionId?: string }} */ args) => {
    if (args?.sessionId) return sessions.get(args.sessionId) || null
    return {
      trackedSessions: sessions.size,
      mediaAlerts,
      handoffAlerts,
    }
  }

  exports.lineage = () => ({
    module: 'botstack-context-guard',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['context-guard'],
  })
})()
