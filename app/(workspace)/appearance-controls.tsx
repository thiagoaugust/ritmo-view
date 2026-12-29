import { useState, useSyncExternalStore } from "react";
import { appearance, appearanceStoragePrefix, type Preference } from "../appearance-preferences";
import { Icon } from "./ui-icon";
import { Modal } from "./modal";

const names = Object.keys(appearance) as Preference[];
const themeOrder = ["light", "dark", "system"] as const;
const themeIcons = { light: "sun", dark: "moon", system: "screen" } as const;
const appearanceEvent = "ritmo:appearance";
const defaults = () => names.map((name) => appearance[name].initial).join(" ");
const snapshot = () => names.map((name) => document.documentElement.dataset[name] ?? appearance[name].initial).join(" ");

function subscribe(onChange: () => void) {
  function sync(event: StorageEvent) {
    if (event.storageArea !== localStorage) return;
    if (event.key === null) {
      for (const name of names) delete document.documentElement.dataset[name];
    } else {
      const name = names.find((name) => event.key === appearanceStoragePrefix + name);
      if (!name) return;
      if (event.newValue && Object.hasOwn(appearance[name].options, event.newValue)) {
        document.documentElement.dataset[name] = event.newValue;
      } else delete document.documentElement.dataset[name];
    }
    onChange();
  }
  window.addEventListener("storage", sync);
  window.addEventListener(appearanceEvent, onChange);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(appearanceEvent, onChange);
  };
}

function setPreference(name: Preference, value: string) {
  document.documentElement.dataset[name] = value;
  try {
    localStorage.setItem(appearanceStoragePrefix + name, value);
  } catch {
    // The current page still keeps the selected appearance.
  }
  window.dispatchEvent(new Event(appearanceEvent));
}

export function AppearanceControls() {
  const values = useSyncExternalStore(subscribe, snapshot, defaults).split(" ");
  const theme = values[0] as keyof typeof themeIcons;
  const nextTheme = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length];
  const [settings, setSettings] = useState(false);

  return <div className="appearance-controls">
    <button className="icon-button" type="button" title={`Tema ${appearance.theme.options[theme]} · alternar para ${appearance.theme.options[nextTheme]}`}
      aria-label={`Tema atual: ${appearance.theme.options[theme]}. Alternar para ${appearance.theme.options[nextTheme]}`}
      onClick={() => setPreference("theme", nextTheme)}><Icon name={themeIcons[theme]} /></button>
    <button className="icon-button" type="button" title="Configurações de aparência" aria-label="Configurações de aparência"
      aria-haspopup="dialog" onClick={() => setSettings(true)}><Icon name="settings" /></button>
    {settings && <Modal title="Aparência" close={() => setSettings(false)}>
      <div className="appearance-options">
        {names.map((name, index) => <fieldset className="appearance-group" key={name}>
          <legend>{appearance[name].label}</legend>
          <div className="appearance-choices">{Object.entries(appearance[name].options).map(([value, label]) => <label key={value}>
            <input type="radio" name={name} value={value} checked={values[index] === value} onChange={() => setPreference(name, value)} />
            <span>{label}</span>
          </label>)}</div>
        </fieldset>)}
      </div>
    </Modal>}
  </div>;
}
