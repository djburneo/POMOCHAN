import { useText } from "./language"
import { useLayoutEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api, BUILTINS, FullState, ImageRef, Messages, Phase, imageUrl, PHASES, PHASE_LABELS, sameImage } from "./api";
import CharacterMessages from "./CharacterMessages";
import "./ImageStore.css";

const ALL = "All";

interface StoreItem {
  id: string;
  name: string;
  category: string;
  image: ImageRef;
  messages: Messages;
}

interface Props {
  phase: Phase;
  close: () => void;
  state: FullState;
  onChange: (state: FullState) => void;
  apply: (image: ImageRef | null, messages?: Messages) => void;
}

export default function ImageStore({ phase, close, state, onChange, apply }: Props) {
  const t = useText()
  const { characters, images } = state;
  const modal = useRef<HTMLDialogElement>(null);
  const confirmDelete = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const [selection, setSelection] = useState(images[phase]);
  const [drafts, setDrafts] = useState<Record<string, Messages>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const items: StoreItem[] = BUILTINS.map((b) => ({
    id: `builtin:${b.id}`,
    name: b.name,
    category: b.category,
    image: { kind: "builtin", value: b.id },
    messages: b.messages,
  }));

  for (const character of characters) {
    items.push({
      id: character.path,
      name: character.name,
      messages: character.messages,
      category: "Custom",
      image: { kind: "custom", value: character.path },
    });
  }

  const categories = [ALL, ...Array.from(new Set(items.map((item) => item.category)))];

  const filter = categories.includes(category) ? category : ALL;
  const term = query.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      (filter === ALL || item.category === filter) &&
      item.name.toLowerCase().includes(term),
  );

  const current = items.find(item => sameImage(item.image, selection));
  const messages = current && (drafts[current.id] ?? current.messages);
  const valid = !messages || PHASES.every(key => messages[key].trim().length > 0);

  function select(image: ImageRef | null) {
    setSelection(image);
    setError("");
  }

  async function perform(action: "preview" | "save" | "delete") {
    setBusy(true);
    setError("");
    try {
      if (action === "save") {
        const edits = current?.image.kind === "custom" ? drafts[current.id] : undefined;
        apply(selection, edits);
        close();
      } else if (action === "preview" && selection && messages) {
        await api.previewOverlay(phase, selection, selection.kind === "builtin" ? t(messages[phase]) : messages[phase].trim());
      } else if (action === "delete" && selection?.kind === "custom") {
        const next = await api.deleteCharacter(selection.value);
        onChange(next);
        select(next.images[phase]);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function chooseFile() {
    setBusy(true);
    setError("");
    try {
      const path = await open({
        multiple: false,
        directory: false,
        filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg"] }],
      });
      if (typeof path !== "string") return;
      const next = await api.importImage(path);
      onChange(next);
      select({ kind: "custom", value: next.characters[next.characters.length - 1].path });
      setQuery("");
      setCategory(ALL);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="library-modal" ref={modal} aria-labelledby="library-title"
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <header>
        <div>
          <h2 id="library-title">{t("Choose character")}</h2>
          <strong>{t(PHASE_LABELS[phase])}</strong>
        </div>
        <button disabled={busy} aria-label={t("Close library")} onClick={close}>×</button>
      </header>
      <div className="character-library">
        <div className="search-field">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="10" cy="10" r="7" />
            <path d="M15 15l6 6" />
          </svg>
          <input
            className="store-search"
            type="search"
            aria-label={t("Search images")}
            placeholder={t("Search images")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="character-layout">
          <div className="store-section">
            <strong>{t("Character library")}</strong>
            <div className="store-body">
              <aside className="store-categories">
                {categories.map((name) => (
                  <button
                    key={t(name)}
                    className={`store-category ${name === filter ? "active" : ""}`}
                    onClick={() => setCategory(name)}
                  >
                    {t(name)}
                  </button>
                ))}
              </aside>

              <div className="store-grid">
                <button className="store-item store-add" disabled={busy} onClick={chooseFile}>
                  <svg aria-hidden="true" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <path d="M32 19v26M19 32h26" />
                  </svg>
                  <span>{t("Add image")}</span>
                </button>
                {visible.map((item) => {
                  const selected = sameImage(item.image, selection);
                  const assigned = PHASES.filter(key => sameImage(images[key], item.image));
                  const description = assigned.map(key => t(PHASE_LABELS[key])).join(", ");
                  return (
                    <button
                      key={item.id} disabled={busy}
                      aria-pressed={selected}
                      title={description ? item.name + " · " + description : item.name}
                      className={`store-item ${selected ? "selected" : ""}`}
                      onClick={() => select(selected ? null : item.image)}
                    >
                      <img src={imageUrl(item.image)} alt="" draggable={false} />
                      <span>{item.name}</span>
                      <span className="phase-dots" aria-hidden="true">
                        {assigned.map(key => <i key={key} data-phase={key} />)}
                      </span>
                    </button>
                  );
                })}
                {visible.length === 0 && <p className="store-empty">{t("No images match your search.")}</p>}
              </div>
            </div>
          </div>
          {current && messages ? (
            <CharacterMessages key={current.id} phase={phase} name={current.name}
              messages={messages} custom={current.image.kind === "custom"} busy={busy}
              edit={next => setDrafts({ ...drafts, [current.id]: next })}
              remove={() => confirmDelete.current?.showModal()}
              preview={() => perform("preview")} />
          ) : <p className="character-panel">{t("No popup will appear for this phase.")}</p>}
        </div>
      </div>
      {error && <small className="error" role="alert">{error}</small>}
      <footer>
        <button disabled={busy} onClick={close}>{t("Cancel")}</button>
        <button disabled={busy || !valid} className="primary" onClick={() => perform("save")}>{t("Apply")}</button>
      </footer>
      <dialog ref={confirmDelete} className="delete-character" aria-labelledby="delete-title">
        <h3 id="delete-title">{t("Delete")} {current?.name}?</h3>
        <p>{t("This immediately removes the character and its messages. Phases using it return to their default images. Your original file stays on your computer.")}</p>
        <footer>
          <button onClick={() => confirmDelete.current?.close()}>{t("Cancel")}</button>
          <button className="primary" onClick={() => {
            confirmDelete.current?.close();
            void perform("delete");
          }}>{t("Delete character")}</button>
        </footer>
      </dialog>
    </dialog>
  );
}
