export const appearance = {
  theme: { label: "Tema", initial: "system", options: { light: "Dia", dark: "Noite", system: "Automático" } },
  density: { label: "Densidade", initial: "comfortable", options: { compact: "Compacta", comfortable: "Confortável", spacious: "Espaçosa" } },
  fontSize: { label: "Tamanho da fonte", initial: "standard", options: { small: "Pequena", standard: "Padrão", large: "Grande", extraLarge: "Extra grande" } },
} as const;

export type Preference = keyof typeof appearance;
export const appearanceStoragePrefix = "ritmo:appearance:";

export const appearanceBootstrap = `
for (const [name, preference] of Object.entries(${JSON.stringify(appearance)})) {
  try {
    const value = localStorage.getItem(${JSON.stringify(appearanceStoragePrefix)} + name);
    if (Object.hasOwn(preference.options, value)) document.documentElement.dataset[name] = value;
  } catch {}
}`;
