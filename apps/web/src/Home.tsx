import { useState, type CSSProperties } from "react";
import { looksLikeUrl } from "./ui/dom";
import { isImageFile, NOT_A_PHOTO } from "./photo";
import { DEMOS } from "./sources";
import { Coil } from "./brand/Coil";
import { DemoArt } from "./brand/DemoArt";
import hero768 from "./brand/assets/hero-768.webp";
import hero1280 from "./brand/assets/hero-1280.webp";
import hero1920 from "./brand/assets/hero-1920.webp";

/** What an example does, as the verb on its card (the view it opens: Read, Fill a form, New layout, Agent). */
const GO: Record<string, string> = { focus: "Read it", wayfill: "Fill it in", recast: "See the layout", handrail: "Hand it to your agent" };

/** How it works: one line each. The privacy story is told here, once (values never leave the device: step 3). */
const STEPS: { title: string; body: string }[] = [
  { title: "On your device first", body: "Uses your browser's built-in AI when it has one." },
  { title: "The cloud only for structure", body: "Otherwise the cloud reads the page and the form's questions." },
  { title: "Your answers never leave", body: "What you type into a form is never sent or saved online." },
];

/** Where the extension install routes are (README, Install): the release download and build-it-yourself. */
export const EXTENSION_STEPS_URL = "https://github.com/xkazm04/distill#install";

/** The privacy policy, a static page next to the app (apps/web/public/privacy.html, hosted at /privacy.html). */
export const PRIVACY_URL = "privacy.html";

const buildIt = (
  <a href={EXTENSION_STEPS_URL} target="_blank" rel="noreferrer">get the Distill extension</a>
);

/** Stagger order for the entrance animation (CSS reads --i). */
const at = (i: number) => ({ "--i": i }) as CSSProperties;

export function Home({ onPaste, onPdf, onLetter }: {
  onPaste: (input: string) => void;
  onPdf?: (file: File) => Promise<void>;
  /** A photo of a letter was chosen: it is read on this device first (held in memory only). */
  onLetter?: (file: File) => void;
}) {
  const [text, setText] = useState("");
  const [note, setNote] = useState<"empty" | "url" | null>(null);
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [letterNote, setLetterNote] = useState<string | null>(null);

  function chooseLetter(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same photo can be chosen again
    if (!file || !onLetter) return;
    if (!isImageFile(file)) { setLetterNote(NOT_A_PHOTO); return; }
    setLetterNote(null);
    onLetter(file);
  }

  async function choosePdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be chosen again
    if (!file || !onPdf) return;
    setPdfNote(null);
    try { await onPdf(file); } catch (err) { setPdfNote(err instanceof Error ? err.message : "Distill could not open this file."); }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) { setNote("empty"); return; }
    if (looksLikeUrl(text)) { setNote("url"); return; }
    setNote(null);
    onPaste(text);
  }

  const files = onPdf || onLetter;
  return (
    <main className="home">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <div className="hero-words reveal" style={at(0)}>
            {/* The wordmark is the header's (above this column); the page's name is still the first thing a reader hears. */}
            <h1 className="tagline" id="home-title"><span className="visually-hidden">Distill: </span>Only what matters on the page.</h1>
            <p className="lead">Paste a letter, a form or a web page. Get it in plain words, and fill it in step by step.</p>
          </div>

          {/* ONE start card: paste is the primary path; a PDF form and a photo of a letter are the two other doors. */}
          <div className="start-card card-print reveal" style={at(1)} data-testid="start-card">
            <form onSubmit={submit} className="paste">
              <label htmlFor="paste">Paste a page, a form or a letter</label>
              <textarea id="paste" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste here" />
              {note && (
                <p className="notice" role="status" data-testid="home-note">
                  {note === "empty" ? "Paste some text or a page first." : (
                    <>A web page cannot open other websites. Copy the page text and paste it here, or {buildIt} to
                      read any page.</>
                  )}
                </p>
              )}
              <button type="submit" className="btn btn-primary btn-lg drip">Make it clear</button>
            </form>

            {files && (
              <div className="start-files">
                <div className="start-doors">
                  {onPdf && (
                    <label className="btn" data-testid="open-pdf">
                      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3h9l4 4v14H6zM15 3v4h4M9 13h6M9 17h4" /></svg>
                      Open a PDF form
                      <input type="file" accept="application/pdf,.pdf" className="visually-hidden" onChange={(e) => void choosePdf(e)} />
                    </label>
                  )}
                  {onLetter && (
                    <span className="start-door" data-testid="letter-card">
                      <label className="btn" data-testid="open-letter">
                        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" /></svg>
                        Photo of a letter
                        <input type="file" accept="image/*" className="visually-hidden" onChange={chooseLetter} />
                      </label>
                    </span>
                  )}
                </div>
                <p className="muted start-privacy" data-testid="start-privacy">
                  {onLetter ? "Files are read on this device first. A photo goes to the cloud only if you say yes."
                    : "The PDF opens on this device and is never uploaded."}
                </p>
                {pdfNote && <p className="notice notice-warn" role="alert" data-testid="pdf-note">{pdfNote}</p>}
                {letterNote && <p className="notice notice-warn" role="alert" data-testid="letter-note">{letterNote}</p>}
              </div>
            )}
          </div>
        </div>

        <div className="hero-print reveal" style={at(2)}>
          <img className="hero-scene" src={hero1280} srcSet={`${hero768} 768w, ${hero1280} 1280w, ${hero1920} 1920w`}
            sizes="(max-width: 900px) 100vw, 640px" width={1920} height={1080} fetchPriority="high"
            alt="Forms and letters in many languages go into a still. Out come three simple steps: Read, Check, Done." />
        </div>
      </section>

      <section className="examples" aria-labelledby="examples-h">
        <h2 id="examples-h" className="section-title reveal" style={at(2)}>Try an example</h2>
        <ExampleCards from={3} />
      </section>

      <section className="how" aria-labelledby="how-h">
        <h2 id="how-h" className="section-title reveal" style={at(7)}>How it works</h2>
        <div className="how-track">
          <Coil className="how-coil" turns={28} fill />
          <ol className="how-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="how-step reveal" style={at(8 + i)}>
                <span className="how-num" aria-hidden="true">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="home-foot">
        <Coil className="foot-coil" turns={6} />
        <p className="muted home-links">
          <a href={EXTENSION_STEPS_URL} target="_blank" rel="noreferrer">Get the Distill extension</a> to read any page
          <span aria-hidden="true"> · </span>
          <a href={PRIVACY_URL} data-testid="privacy-link">Privacy policy</a>
        </p>
      </footer>
    </main>
  );
}

/** The example pages as cards, each named by what it lets you do. Home lists them; so does a dead end (a missing example). */
export function ExampleCards({ from = 0 }: { from?: number }) {
  return (
    <ul className="demos demo-cards">
      {DEMOS.map((d, i) => (
        <li key={d.id} className="reveal" style={at(from + i)}>
          <a className={`card demo demo-${d.id}`} href={`#/demo/${d.id}/${d.tab}`} data-testid={`demo-${d.id}`}>
            <span className="demo-plate"><DemoArt id={d.id} /></span>
            <span className="demo-text">
              <strong>{d.title}</strong>
              <span>{d.blurb}</span>
            </span>
            <span className="demo-go">{GO[d.tab] ?? "Read it"} <span aria-hidden="true">→</span></span>
          </a>
        </li>
      ))}
    </ul>
  );
}
