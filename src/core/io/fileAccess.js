/**
 * Lecture et écriture des plans sur le disque.
 *
 * Chrome et Edge offrent l'API File System Access : vraies boîtes de
 * dialogue « Ouvrir » et « Enregistrer sous », et un « handle » qui permet de
 * réenregistrer le même fichier (Ctrl+S) sans redemander où.
 *
 * Ailleurs, on se rabat sur un <input type="file"> pour ouvrir et sur un
 * téléchargement pour enregistrer.
 *
 * Toutes les fonctions retournent null si l'utilisateur annule.
 */

import { PLAN_FILE_EXTENSION } from './planFile.js';

export const supportsFileHandles =
  typeof window !== 'undefined' && 'showOpenFilePicker' in window && 'showSaveFilePicker' in window;

const PICKER_TYPES = [
  { description: 'Plan minicad', accept: { 'application/json': [PLAN_FILE_EXTENSION] } },
];

/** Identifiant qui fait revenir les dialogues au dernier dossier utilisé. */
const PICKER_ID = 'minicad-plans';

const isAbort = (error) => error?.name === 'AbortError';

/**
 * Demande un plan à ouvrir et lit son contenu.
 * @returns {Promise<{ text: string, name: string, handle: FileSystemFileHandle | null } | null>}
 */
export async function pickPlanToOpen() {
  if (supportsFileHandles) {
    try {
      const [handle] = await window.showOpenFilePicker({ id: PICKER_ID, types: PICKER_TYPES });
      const file = await handle.getFile();
      return { text: await file.text(), name: file.name, handle };
    } catch (error) {
      if (isAbort(error)) return null;
      throw error;
    }
  }

  const file = await pickWithInput();
  return file ? { text: await file.text(), name: file.name, handle: null } : null;
}

function pickWithInput() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${PLAN_FILE_EXTENSION},.json`;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/**
 * Demande où enregistrer un nouveau fichier.
 * @returns {Promise<FileSystemFileHandle | null>}
 */
export async function pickSaveTarget(suggestedName) {
  try {
    return await window.showSaveFilePicker({ id: PICKER_ID, suggestedName, types: PICKER_TYPES });
  } catch (error) {
    if (isAbort(error)) return null;
    throw error;
  }
}

/**
 * Écrit le texte dans le fichier (remplace son contenu). Le navigateur écrit
 * d'abord dans un fichier temporaire : en cas d'échec, on l'abandonne et
 * l'ancien fichier reste intact.
 */
export async function writeToHandle(handle, text) {
  const writable = await handle.createWritable();
  try {
    await writable.write(text);
  } catch (error) {
    await writable.abort();
    throw error;
  }
  await writable.close();
}

/** Repli : propose le fichier en téléchargement. */
export function downloadText(text, fileName) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
