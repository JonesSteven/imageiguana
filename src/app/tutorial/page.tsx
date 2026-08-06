import Link from "next/link";

export const metadata = { title: "Tutorial — Image Iguana" };

/** Small helpers to keep the section markup consistent. */
function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 space-y-3">
      <h2 className="text-lg font-semibold text-neutral-100 border-b border-neutral-800 pb-2">
        {title}
      </h2>
      {children}
    </section>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-neutral-300 leading-relaxed">{children}</p>;
}

function Li({ children }: { children: React.ReactNode }) {
  return <li className="text-sm text-neutral-300 leading-relaxed">{children}</li>;
}

function K({ children }: { children: React.ReactNode }) {
  return (
    <span className="px-1.5 py-0.5 rounded-md border border-neutral-700 bg-neutral-900 text-neutral-200 text-[0.85em] whitespace-nowrap">
      {children}
    </span>
  );
}

const SECTIONS = [
  ["studio", "The Studio"],
  ["settings", "Models & settings"],
  ["references", "Reference images"],
  ["markup", "Markup: point at your edits"],
  ["multi", "Variants, variations & keyframe pairs"],
  ["prompts", "The prompt library & builder"],
  ["image-to-prompt", "Creating prompts from images"],
  ["gallery", "The gallery: tags, stars & bulk actions"],
  ["usage", "Usage & cost"],
  ["modes", "Interface modes"],
] as const;

export default function TutorialPage() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-10">
        <div>
          <h1 className="text-2xl font-semibold">🦎 Image Iguana tutorial</h1>
          <p className="text-sm text-neutral-400 mt-2 leading-relaxed">
            Image Iguana is a studio for generating and organizing AI images with Google&apos;s
            Gemini image models. This page walks through everything in the interface. Jump to a
            section:
          </p>
          <div className="flex flex-wrap gap-2 mt-4">
            {SECTIONS.map(([id, title]) => (
              <a
                key={id}
                href={`#${id}`}
                className="px-3 py-1 rounded-full border border-neutral-700 text-sm text-neutral-300 hover:border-emerald-500/60 hover:text-emerald-300 transition-colors"
              >
                {title}
              </a>
            ))}
          </div>
        </div>

        <Section id="studio" title="The Studio">
          <P>
            The Studio (the home page) is organized around <strong>conversations</strong> — chats
            with the image model, listed in the left sidebar. Type what you want in the prompt box
            and press <K>Enter</K> (or click <K>Generate</K>); the image appears in the thread
            above. Each conversation remembers its own model and settings.
          </P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              <strong>Continue conversation</strong> (checkbox under the prompt box): when on, your
              next prompt <em>edits the previous result</em> — &quot;make the sky stormy&quot;
              changes the last image instead of starting over. Turn it off to generate something
              independent in the same conversation. It becomes available after the first successful
              image.
            </Li>
            <Li>
              <strong>⤴ Continue from this result</strong> (under any earlier successful image):
              points the conversation back at that image, so your next chained edit continues from
              it instead of the latest one — handy when a later experiment went the wrong way.
            </Li>
            <Li>
              Hover an image for actions: <K>☆</K> star it, tag it (the tag icon), <K>⬇</K>{" "}
              download, <K>📎</K> use it as a reference for the next generation, and <K>✨</K> start
              a fresh conversation seeded with it.
            </Li>
            <Li>
              In the sidebar, double-click a conversation to rename it; hover for the tag,
              abandon (<K>✕</K> — hides it, keeps images) and delete (<K>🗑</K> — permanent,
              removes its images too) buttons.
            </Li>
            <Li>
              Failed generations show the error with a <K>Retry</K> button. Under each of your own
              messages, <K>↺ Reuse</K> puts that prompt back in the box and{" "}
              <K>✨ Reuse in new</K> starts a new conversation with it.
            </Li>
          </ul>
        </Section>

        <Section id="settings" title="Models & settings">
          <P>
            The right-hand panel controls how images are made. Everything is saved per
            conversation.
          </P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              <strong>Model</strong>: Flash Lite is fastest and cheapest; Flash is the versatile
              default; 3 Pro gives the highest quality; 2.5 Flash is a legacy option. Each card
              lists what the model supports — the other controls adapt automatically.
            </Li>
            <Li>
              <strong>Aspect ratio & resolution</strong>: from square 512px drafts up to 4K
              widescreen (model permitting).
            </Li>
            <Li>
              <strong>Thinking</strong>: higher thinking improves complex compositions but is
              slower and billed more.
            </Li>
            <Li>
              <strong>Google Search grounding</strong>: lets the model look things up (current
              events, real places) before drawing, on models that support it.
            </Li>
            <Li>
              The footer under the prompt box always shows the current model, size, and an
              estimated cost (≈$) for the next generation.
            </Li>
          </ul>
        </Section>

        <Section id="references" title="Reference images">
          <P>
            Click <K>📎 Refs</K> (or paste / drag images into the prompt box) to attach reference
            images that guide the generation. Each reference has a <strong>role</strong>:
          </P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              <strong>Objects</strong> — things to include in the image.
            </Li>
            <Li>
              <strong>Characters</strong> (emerald border) — people or creatures whose identity
              should stay consistent. Give them a name in the label field and use it in your
              prompt.
            </Li>
            <Li>
              <strong>Style</strong> (purple border) — images whose look and palette should be
              matched.
            </Li>
          </ul>
          <P>
            Hover a thumbnail to remove it, move it between roles, or <K>📝</K> have the AI
            describe it as a prompt. The panel shows exactly what reference guidance is appended to
            your prompt, and — on models that support it — a field for a YouTube URL to use a video
            as input. Role limits depend on the model; extra images are adjusted automatically when
            you switch models.
          </P>
        </Section>

        <Section id="markup" title="Markup: point at your edits">
          <P>
            When words alone can&apos;t pin down <em>where</em> a change should go, draw it. Click{" "}
            <K>✏️</K> on any generated image (or on a reference thumbnail, or from the full-size
            view) to open the markup editor. Draw rectangles, circles, arrows, or freehand lines in
            the color of your choice — for example, box the empty spot on a table where a birthday
            cake should appear.
          </P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              <strong>Attach to prompt</strong> stages the annotated image as a{" "}
              <strong>Markup</strong> reference (amber border) in the composer. Describe the edit
              in the note field — e.g. <em>&quot;put a birthday cake in the marked spot&quot;</em>{" "}
              — and just hit Generate: with a note attached, no prompt text is required.
            </Li>
            <Li>
              The note travels with the image, and the model is told the drawn shapes are
              instructions only — they won&apos;t appear in the result. Prompt text you do type is
              sent as usual, alongside the note.
            </Li>
            <Li>
              Only one markup image can be attached at a time; marking up another image replaces
              it. Marking up a staged reference replaces that reference with the annotated copy.
            </Li>
          </ul>
        </Section>

        <Section id="multi" title="Variants, variations & keyframe pairs">
          <P>When one image isn&apos;t enough, the buttons beside the prompt box fan out:</P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              <strong>×N variants</strong>: pick ×2–×4 to generate several takes of the same prompt
              side by side, then keep the best (star it, or use ⤴ to continue from it).
            </Li>
            <Li>
              <strong>✨ Prompt variations</strong>: the AI rewrites your prompt into 2–4
              purposeful variations — different <em>camera angles</em>, <em>moments in time</em>,{" "}
              <em>poses & expressions</em>, or <em>free</em> variation. Review and edit them first,
              then generate the whole set. Great for building image sets to seed video generation.
            </Li>
            <Li>
              <strong>🎬 Pair</strong>: keyframe pairs for video work. Enter a start-frame prompt
              plus an &quot;end state&quot; describing what has changed; the end frame is generated
              as an edit of the start frame, so the two stay visually consistent — ideal for
              first/last-frame video tools.
            </Li>
          </ul>
          <P>
            These apply to fresh generations (not chained edits), and results appear as a labeled
            comparison strip in the conversation.
          </P>
        </Section>

        <Section id="prompts" title="The prompt library & builder">
          <P>
            The <strong>Prompts</strong> page stores reusable prompts. Each card can be sent to the
            Studio (<em>Add to conversation</em> / <em>Start new</em>), edited, duplicated, tagged,
            and searched.
          </P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              The <strong>builder</strong> composes a prompt by answering questions — subject,
              purpose, style, lighting, camera, mood, and more. Answer as many or as few as you
              like; the text updates live and can be hand-edited (which the builder respects and
              warns before overwriting).
            </Li>
            <Li>
              Format choices like &quot;character sheet&quot; or &quot;sticker&quot; automatically
              add detailed layout guidance so the model produces clean results.
            </Li>
            <Li>
              When a generation used a library prompt, the turn shows a{" "}
              <strong>&quot;From prompt&quot;</strong> link back to it (with a{" "}
              <em>customized</em> badge if you edited it before sending).
            </Li>
          </ul>
        </Section>

        <Section id="image-to-prompt" title="Creating prompts from images">
          <P>
            The AI can reverse-engineer a prompt from any picture — useful for re-creating a look
            or as a starting point:
          </P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              <strong>🖼 Create prompt from image</strong> (below the Studio prompt box): upload
              any image and its re-creation prompt replaces your draft.
            </Li>
            <Li>
              <strong>📝 on a reference thumbnail</strong>: describes an already-attached reference
              as a prompt.
            </Li>
            <Li>
              <strong>📝 Re-create as prompt</strong> (in a gallery image&apos;s detail view):
              analyze any generated image, then copy the prompt, send it to the Studio, or save it
              to the library.
            </Li>
            <Li>
              <strong>Start from an image</strong> (top of the prompt builder): the image&apos;s
              description leads the built prompt, and your question answers supplement it.
            </Li>
          </ul>
        </Section>

        <Section id="gallery" title="The gallery: tags, stars & bulk actions">
          <P>
            The <strong>Gallery</strong> shows every image you&apos;ve generated, filterable by
            model, conversation, tag, star, and date range.
          </P>
          <ul className="list-disc pl-5 space-y-1.5">
            <Li>
              <strong>Stars</strong>: mark favorites from the gallery, the detail view, or the
              Studio thread, then filter with <K>★ Starred</K>.
            </Li>
            <Li>
              <strong>Tags</strong>: tagging a <em>conversation</em> (sidebar tag button) tags
              every image in it — including future ones — while each image&apos;s tags stay
              individually editable in the detail view or the Studio thread.
            </Li>
            <Li>
              Click an image for the <strong>detail view</strong>: full metadata, tag editing,
              download, jump to its conversation, use as reference, re-create as prompt, and
              permanent delete.
            </Li>
            <Li>
              <strong>☑ Select</strong> mode: click images to select them, then bulk delete, star,
              unstar, or add/remove a tag.
            </Li>
            <Li>
              <strong>⬇ Download set</strong> (in select mode): exports the selection as a zip in
              the order you clicked — files named <K>shot-01…</K>, <K>shot-02…</K> plus a{" "}
              <K>prompts.txt</K> manifest — ready to feed a video-generation tool.
            </Li>
          </ul>
        </Section>

        <Section id="usage" title="Usage & cost">
          <P>
            The <strong>Usage</strong> page estimates your spending: totals for today, the last 7
            and 30 days, and all time; a per-day chart; and a per-model breakdown, plus how much
            storage your images occupy. The figures are estimates computed from public per-image
            rates — always confirm real spending with Google, as the page&apos;s disclaimer
            explains.
          </P>
        </Section>

        <Section id="modes" title="Interface modes">
          <P>
            The <K>👁</K> button in the header switches between two looks. <strong>High
            visibility</strong> (the default) uses larger text and icons, higher contrast, and
            keeps action buttons always visible. <strong>Compact</strong> is denser and quieter,
            with actions appearing on hover — built for power users. Your choice is remembered on
            this device.
          </P>
        </Section>

        <div className="pt-4 border-t border-neutral-800">
          <Link href="/" className="text-sm text-emerald-400/90 hover:text-emerald-300">
            ← Back to the Studio
          </Link>
        </div>
      </div>
    </div>
  );
}
