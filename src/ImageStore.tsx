import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api, BUILTINS, FullState, ImageRef, imageUrl, Phase, PHASE_LABELS } from "./api";
import "./ImageStore.css";

const ALL = "All";

interface StoreItem {
  id: string;
  name: string;
  category: string;
  image: ImageRef;
}

interface Props {
  phase: Phase;
  current: ImageRef;
  run: (action: () => Promise<FullState>) => Promise<void>;
}

function sameImage(a: ImageRef, b: ImageRef): boolean {
  return a.kind === b.kind && a.value === b.value;
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export default function ImageStore({ phase, current, run }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const [revealed, setRevealed] = useState<string | null>(null);

  const items: StoreItem[] = BUILTINS.map((b) => ({
    id: `builtin:${b.id}`,
    name: b.name,
    category: b.category,
    image: { kind: "builtin", value: b.id },
  }));

  if (current.kind === "custom") {
    items.push({
      id: `custom:${current.value}`,
      name: fileName(current.value),
      category: "Custom",
      image: current,
    });
  }

  const categories = [ALL, ...Array.from(new Set(items.map((item) => item.category)))];

  const term = query.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      (category === ALL || item.category === category) &&
      item.name.toLowerCase().includes(term),
  );

  async function chooseFile() {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg"] }],
    });
    if (typeof path === "string") {
      await run(() => api.importImage(phase, path));
    }
  }

  function select(item: StoreItem) {
    if (item.image.kind === "builtin") {
      void run(() => api.setBuiltinImage(phase, item.image.value));
    }
  }

  return (
    <div className="store-section">
      <div className="store-head">
        <img className="store-current" src={imageUrl(current)} alt="" />
        <div>
          <strong>{PHASE_LABELS[phase]}</strong>
          <small>{current.kind === "custom" ? "Your image" : "Built-in"}</small>
        </div>
        <button className="store-choose" onClick={chooseFile}>
          Choose file
        </button>
      </div>

      <input
        className="store-search"
        type="search"
        placeholder="Search images"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="store-body">
        <aside className="store-categories">
          {categories.map((name) => (
            <button
              key={name}
              className={`store-category ${name === category ? "active" : ""}`}
              onClick={() => setCategory(name)}
            >
              {name}
            </button>
          ))}
        </aside>

        <div className="store-grid">
          {visible.map((item) => {
            const selected = sameImage(item.image, current);
            const isRevealed = revealed === item.id;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                title={item.name}
                className={`store-item ${selected ? "selected" : ""}`}
                onClick={() => select(item)}
                onDoubleClick={() => setRevealed(isRevealed ? null : item.id)}
              >
                <img src={imageUrl(item.image)} alt={item.name} draggable={false} />
                <span>{item.name}</span>
                {isRevealed && (
                  <button
                    className="store-preview"
                    onClick={(e) => {
                      e.stopPropagation();
                      void api.previewOverlay(phase, item.image);
                    }}
                  >
                    Preview
                  </button>
                )}
              </div>
            );
          })}
          {visible.length === 0 && <p className="store-empty">No images match your search.</p>}
        </div>
      </div>
    </div>
  );
}
