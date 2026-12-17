const statement =
  "The future of search is in AI answers. See when your brand is mentioned, recommended, or cited."

const words = statement.split(" ")
const accentWordCount = "The future of search".split(" ").length

function getWordOpacity(progress: number, index: number) {
  const start = (index / (words.length - 1)) * 0.74
  const fraction = Math.min(Math.max((progress - start) / 0.14, 0), 1)

  return fraction * fraction * (3 - 2 * fraction)
}

export function ScrollFeatureVisual({ progress }: { progress: number }) {
  return (
    <h2
      id="future-of-search-heading"
      className="mx-auto max-w-[20rem] text-balance text-center text-[clamp(1.9rem,8vw,3.15rem)] font-bold leading-[1.12] tracking-[-0.04em] sm:max-w-5xl sm:text-[clamp(3rem,5.5vw,4.5rem)] lg:max-w-6xl lg:text-[clamp(3.1rem,4vw,4.4rem)]"
    >
      <span className="sr-only">{statement}</span>
      <span aria-hidden="true">
        {words.map((word, index) => (
          <span key={index}>
            <span className="relative inline-block whitespace-nowrap text-muted-foreground/75">
              {word}
              <span
                style={{ opacity: getWordOpacity(progress, index) }}
                className={`absolute inset-0 motion-reduce:opacity-100! ${
                  index < accentWordCount ? "text-primary" : "text-foreground"
                }`}
              >
                {word}
              </span>
            </span>
            {index < words.length - 1 ? " " : null}
          </span>
        ))}
      </span>
    </h2>
  )
}
