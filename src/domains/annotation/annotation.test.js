import { describe, expect, it } from 'vitest';
import { createDocument } from '../../core/model/document.js';
import { getElementType, registerElementType } from '../../core/model/elementTypes.js';
import { serializePlan, parsePlan } from '../../core/io/planFile.js';
import { defaultOptions } from '../../core/tools/registry.js';
import { annotationElementTypes } from './elements.js';
import {
  addLeader,
  addNotes,
  addText,
  annotationAt,
  AnnotType,
  cleanText,
  editingNumbers,
  leaderLayout,
  noteNumberAt,
  notesLayout,
  notesResize,
  notesResizeHandle,
  wrapLine,
  numberedNotes,
  textDistance,
} from './model.js';
import { annotationTools } from './tools.js';

// Les types doivent être connus du noyau pour relire un fichier.
annotationElementTypes.forEach((t) => {
  if (!getElementType(t.type)) registerElementType(t);
});

const toolById = (id) => annotationTools.find((t) => t.id === id);

/**
 * Simule l'application : un plan, un outil, des clics, et un éditeur de
 * texte dont on choisit la réponse (type).
 */
function harness(toolId, doc = createDocument()) {
  const tool = toolById(toolId);
  const h = {
    doc,
    session: {},
    options: defaultOptions(tool),
    /** Dernière demande faite à l'éditeur, et sa suite. */
    editor: null,
    ctx(point) {
      return {
        doc: h.doc,
        input: { raw: point, point, onEndpoint: false, spacing: { minor: 1, major: 10 } },
        tolerance: 50,
        options: h.options,
        session: h.session,
        commit: (next) => {
          h.doc = next;
        },
        editText: (request, done) => {
          h.editor = { request, done };
        },
      };
    },
    click(x, y) {
      tool.click(h.ctx({ x, y }));
    },
    /** Répond à l'éditeur ouvert (null : Échap). */
    type(text) {
      const next = h.editor.done(text, h.doc);
      h.editor = null;
      if (next) h.doc = next;
    },
  };
  return h;
}

describe('cleanText', () => {
  it('retire les lignes vides autour et les espaces de fin de ligne', () => {
    expect(cleanText('\n\n  Ligne 1  \r\nLigne 2\t\n\n')).toBe('  Ligne 1\nLigne 2');
  });

  it('retourne une chaîne vide pour un texte blanc ou invalide', () => {
    expect(cleanText('   \n  ')).toBe('');
    expect(cleanText(42)).toBe('');
  });
});

describe('numberedNotes', () => {
  it('numérote les notes et garde les lignes vides', () => {
    expect(numberedNotes('Isoler les gaines\n\nVérifier le VAV')).toEqual([
      '1. Isoler les gaines',
      '',
      '2. Vérifier le VAV',
    ]);
  });
});

describe('saisie d’un bloc de notes', () => {
  it('numérote déjà la ligne commencée après Entrée', () => {
    expect(editingNumbers('')).toEqual(['1.']);
    expect(editingNumbers('Isoler les gaines\n')).toEqual(['1.', '2.']);
    expect(editingNumbers('A\n\nB')).toEqual(['1.', '', '2.']);
  });

  it('montre le cadre numéroté qui suit le texte tapé', () => {
    const h = harness('notes');
    h.click(0, 0);
    const { request } = h.editor;
    expect(request.list).toBe(true);
    const [preview] = request.preview('Première\nDeuxième');
    expect(preview).toMatchObject({ type: AnnotType.NOTES, text: 'Première\nDeuxième', editing: true });
    // Le texte se tape après la colonne des numéros, plus loin à partir de 10.
    const one = request.at('A').x;
    const ten = request.at('1\n2\n3\n4\n5\n6\n7\n8\n9\n10').x;
    expect(one).toBeGreaterThan(0);
    expect(ten).toBeGreaterThan(one);
    h.type('Première\nDeuxième');
    expect(numberedNotes(h.doc.elements[0].text)).toEqual(['1. Première', '2. Deuxième']);
  });

  it('masque le bloc modifié pendant la saisie', () => {
    const h = harness('notes');
    h.click(0, 0);
    h.type('Une note');
    const id = h.doc.elements[0].id;
    h.click(50, 50);
    expect(h.editor.request.replaces).toBe(id);
  });
});

describe('création', () => {
  it('ignore un texte vide', () => {
    const doc = createDocument();
    expect(addText(doc, { at: { x: 0, y: 0 }, text: '  ', size: 100 })).toBe(doc);
    expect(addLeader(doc, { tip: { x: 0, y: 0 }, at: { x: 1, y: 1 }, text: '', size: 100 })).toBe(doc);
    expect(addNotes(doc, { at: { x: 0, y: 0 }, title: 'NOTES', text: '\n', size: 100 })).toBe(doc);
  });

  it('corrige un alignement ou une rotation invalide', () => {
    const doc = addText(createDocument(), {
      at: { x: 0, y: 0 },
      text: 'A',
      size: 100,
      align: 'diagonal',
      rotation: 45,
    });
    expect(doc.elements[0]).toMatchObject({ align: 'start', rotation: 0, bold: false });
  });
});

describe('sélection', () => {
  const doc = addText(createDocument(), { at: { x: 0, y: 0 }, text: 'Bonjour', size: 100 });
  const text = doc.elements[0];

  it('trouve un texte en cliquant dessus', () => {
    expect(textDistance(text, { x: 200, y: 50 })).toBe(0);
    expect(annotationAt(doc, { x: 200, y: 50 }, 10)?.id).toBe(text.id);
  });

  it('suit l’alignement à droite', () => {
    const right = { ...text, align: 'end' };
    expect(textDistance(right, { x: -200, y: 50 })).toBe(0);
    expect(textDistance(right, { x: 200, y: 50 })).toBeGreaterThan(0);
  });

  it('suit la rotation', () => {
    const turned = { ...text, rotation: 90 };
    expect(textDistance(turned, { x: -50, y: 200 })).toBe(0);
    expect(textDistance(turned, { x: 200, y: 50 })).toBeGreaterThan(0);
  });

  it('ignore les points éloignés', () => {
    expect(annotationAt(doc, { x: 5000, y: 5000 }, 10)).toBeNull();
  });
});

describe('annotation fléchée', () => {
  it('place le texte du côté opposé à la flèche', () => {
    const base = { tip: { x: 0, y: 0 }, text: 'Volet', size: 100 };
    expect(leaderLayout({ ...base, at: { x: 1000, y: -500 } }).align).toBe('start');
    expect(leaderLayout({ ...base, at: { x: -1000, y: -500 } }).align).toBe('end');
  });
});

describe('outil Texte', () => {
  it('écrit un texte à l’endroit cliqué, avec les options', () => {
    const h = harness('text');
    h.options.align = 'middle';
    h.options.weight = 'bold';
    h.click(100, 200);
    expect(h.editor.request).toMatchObject({ at: { x: 100, y: 200 }, align: 'middle', bold: true });
    h.type('Salle mécanique\nNiveau 2');
    expect(h.doc.elements[0]).toMatchObject({
      type: AnnotType.TEXT,
      at: { x: 100, y: 200 },
      text: 'Salle mécanique\nNiveau 2',
      align: 'middle',
      bold: true,
    });
  });

  it('n’ajoute rien si la saisie est annulée', () => {
    const h = harness('text');
    h.click(0, 0);
    h.type(null);
    expect(h.doc.elements).toHaveLength(0);
  });

  it('modifie un texte existant en cliquant dessus', () => {
    const h = harness('text');
    h.click(0, 0);
    h.type('Avant');
    h.click(50, 50);
    expect(h.editor.request.value).toBe('Avant');
    h.type('Après');
    expect(h.doc.elements).toHaveLength(1);
    expect(h.doc.elements[0].text).toBe('Après');
  });

  it('supprime un texte vidé', () => {
    const h = harness('text');
    h.click(0, 0);
    h.type('À effacer');
    h.click(50, 50);
    h.type('');
    expect(h.doc.elements).toHaveLength(0);
  });
});

describe('outil Annotation', () => {
  it('pose la flèche puis le texte', () => {
    const h = harness('leader');
    h.click(0, 0);
    expect(h.editor).toBeNull();
    h.click(1500, -1000);
    expect(h.session.tip).toBeNull();
    h.type('Registre coupe-feu');
    expect(h.doc.elements[0]).toMatchObject({
      type: AnnotType.LEADER,
      tip: { x: 0, y: 0 },
      at: { x: 1500, y: -1000 },
      text: 'Registre coupe-feu',
    });
  });

  it('montre un aperçu de la flèche en cours', () => {
    const h = harness('leader');
    h.click(0, 0);
    const preview = toolById('leader').preview(h.ctx({ x: 800, y: 300 }));
    expect(preview.elements[0]).toMatchObject({ type: AnnotType.LEADER, tip: { x: 0, y: 0 } });
  });
});

describe('outil Notes', () => {
  it('pose un bloc de notes avec son titre', () => {
    const h = harness('notes');
    h.click(0, 0);
    h.type('Isoler les gaines\nVérifier les VAV');
    expect(h.doc.elements[0]).toMatchObject({
      type: AnnotType.NOTES,
      title: 'NOTES',
      text: 'Isoler les gaines\nVérifier les VAV',
    });
  });
});

describe('fichier', () => {
  it('conserve les annotations à l’enregistrement et à la relecture', () => {
    let doc = createDocument();
    doc = addText(doc, { at: { x: 1, y: 2 }, text: 'A\nB', size: 100, align: 'end', rotation: 90, bold: true });
    doc = addLeader(doc, { tip: { x: 0, y: 0 }, at: { x: 10, y: 10 }, text: 'C', size: 50 });
    doc = addNotes(doc, { at: { x: 0, y: 0 }, title: 'NOTES', text: 'D', size: 80 });
    const { doc: read, skipped } = parsePlan(serializePlan(doc));
    expect(skipped).toBe(0);
    expect(read.elements).toEqual(doc.elements);
  });
});

describe('repère de note', () => {
  const notes = () =>
    addNotes(createDocument(), { at: { x: 0, y: 0 }, title: 'NOTES', text: 'Un\n\nDeux\nTrois', size: 100 });

  it('trouve le numéro de la note visée, en sautant les lignes vides', () => {
    const block = notes().elements[0];
    const top = 100 * 0.8 * 0.6 + (100 * 1.25 * 1.4 + 100 * 0.8 * 0.5); // marge + titre
    const row = (i) => ({ x: 200, y: top + 100 * 1.4 * (i + 0.5) });
    expect(noteNumberAt(block, row(0))).toBe(1);
    expect(noteNumberAt(block, row(2))).toBe(2);
    expect(noteNumberAt(block, row(3))).toBe(3);
    expect(noteNumberAt(block, { x: 200, y: 10 })).toBe(1); // sur le titre
  });

  it('choisit une note puis en pose le numéro autant de fois que voulu', () => {
    const h = harness('note-ref', notes());
    h.click(200, 400); // sur la 2e ligne non vide du bloc
    expect(h.session.ref).toMatchObject({ notesId: 1 });
    h.click(5000, 0);
    h.click(6000, 0);
    const refs = h.doc.elements.filter((e) => e.type === AnnotType.NOTE_REF);
    expect(refs).toHaveLength(2);
    expect(refs[0].number).toBe(h.session.ref.number);
  });

  it('ne pose rien tant qu’aucune note n’est choisie', () => {
    const h = harness('note-ref', notes());
    h.click(5000, 0);
    expect(h.doc.elements).toHaveLength(1);
  });

  it('valide les blocs de notes en mode liste (Entrée : note suivante)', () => {
    const h = harness('notes');
    h.click(0, 0);
    expect(h.editor.request.list).toBe(true);
  });
});

describe('largeur d’un bloc de notes', () => {
  const block = (width) => ({
    type: AnnotType.NOTES,
    at: { x: 0, y: 0 },
    title: 'NOTES',
    size: 100,
    text: 'Isoler toutes les gaines de soufflage dans les combles\nVérifier le VAV',
    ...(width ? { width } : {}),
  });

  it('coupe une note entre les mots, et un mot trop long', () => {
    expect(wrapLine('un deux trois quatre', 9)).toEqual(['un deux', 'trois', 'quatre']);
    expect(wrapLine('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrapLine('court', Infinity)).toEqual(['court']);
  });

  it('sans largeur, une rangée par note ; plus étroit, le bloc s’allonge vers le bas', () => {
    const auto = notesLayout(block());
    expect(auto.rows.map((r) => r.number)).toEqual(['1.', '2.']);
    const narrow = notesLayout(block(2000));
    expect(narrow.width).toBe(2000);
    expect(narrow.width).toBeLessThan(auto.width);
    expect(narrow.rows.length).toBeGreaterThan(2);
    expect(narrow.height).toBeGreaterThan(auto.height);
    // Les rangées suivantes d'une note n'ont pas de numéro mais gardent la note.
    expect(narrow.rows[1]).toMatchObject({ number: '', note: 1 });
    expect(narrow.rows.at(-1)).toMatchObject({ note: 2 });
  });

  it('la poignée suit le bord droit et la largeur a un minimum', () => {
    const e = block(2000);
    expect(notesResizeHandle(e).x).toBe(2000);
    expect(notesResize(e, { x: 3000, y: 0 })).toEqual({ width: 3000 });
    const tiny = notesResize(e, { x: 10, y: 0 }).width;
    expect(tiny).toBe(notesLayout(e).minWidth);
    expect(notesLayout({ ...e, width: 1 }).width).toBe(notesLayout(e).minWidth);
  });

  it('le repère de note retrouve la bonne note sur une rangée coupée', () => {
    const e = block(2000);
    const { padding, titleHeight, rows } = notesLayout(e);
    const rowY = (i) => padding * 0.6 + titleHeight + (i + 0.5) * 100 * 1.4;
    expect(noteNumberAt(e, { x: 500, y: rowY(1) })).toBe(1);
    expect(noteNumberAt(e, { x: 500, y: rowY(rows.length - 1) })).toBe(2);
  });

  it('un fichier avec une largeur invalide est refusé', () => {
    const valid = getElementType(AnnotType.NOTES).isValid;
    expect(valid(block(2000))).toBe(true);
    expect(valid(block())).toBe(true);
    expect(valid({ ...block(), width: -5 })).toBe(false);
  });
});
