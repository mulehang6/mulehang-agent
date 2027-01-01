const keywords = new Set([
  'import',
  'type',
  'from',
  'private',
  'export',
  'class',
  'new',
  'if',
  'set',
  'get',
  'return',
  'const',
  'try',
  'finally',
])
export function Syntax({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\/\/.*|'[^']*'|\b\w+\b)/g).map((token, i, all) => {
        const kind = token.startsWith('//')
          ? 'comment'
          : token.startsWith("'")
            ? 'str'
            : keywords.has(token)
              ? 'kw'
              : /^(undefined|number|string|\d+)$/.test(token)
                ? 'num'
                : /^[A-Z]/.test(token)
                  ? 'type'
                  : all[i + 1]?.startsWith('(')
                    ? 'fn'
                    : ''
        return kind ? (
          <span className={kind} key={i}>
            {token}
          </span>
        ) : (
          token
        )
      })}
    </>
  )
}
