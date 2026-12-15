import { describe, expect, it } from 'vitest';
import { parsePlan, serializePlan } from '../../core/io/planFile.js';
import { createDocument, snapPoints } from '../../core/model/document.js';
import { hitTest } from '../../core/model/hitTest.js';
import { defaultOptions, domainOfTool, findTool, getDomains } from '../../core/tools/registry.js';
import '../index.js'; // tous les domaines : vérifie aussi que les touches ne se chevauchent pas
import {
  addDevice,
  addWire,
  CtrlType,
  deviceDistance,
  nextTag,
  toLocal,
  toWorld,
  vavBodyHalf,
  vavInletPoint,
} from './devices.js';
import { pointsList, pointsListCsv } from './points.js';

const p = (x, y) => ({ x, y });

const sensor = (at, kind = 'temperature') => ({ type: CtrlType.SENSOR, at, kind });
const vav = (at, extra = {}) => ({
  type: CtrlType.VAV,
  at,
  rotation: 0,
  inlet: 203.2,
  reheat: 'none',
  ...extra,
});
const damper = (at, kind, extra = {}) => ({
  type: CtrlType.DAMPER,
  at,
  rotation: 0,
  kind,
  width: 304.8,
  ...extra,
});

describe('étiquettes', () => {
  it('numérote chaque préfixe séparément', () => {
    let doc = createDocument();
    doc = addDevice(doc, sensor(p(0, 0)));
    doc = addDevice(doc, sensor(p(500, 0)));
    doc = addDevice(doc, sensor(p(1000, 0), 'co2'));
    doc = addDevice(doc, vav(p(0, 2000)));
    expect(doc.elements.map((e) => e.tag)).toEqual(['T-1', 'T-2', 'CO2-1', 'VAV-1']);
  });

  it('ne réutilise pas un numéro libéré, et respecte une étiquette fournie', () => {
    const doc = addDevice(createDocument(), { ...sensor(p(0, 0)), tag: 'T-7' });
    expect(nextTag(doc, 'T')).toBe('T-8');
    expect(nextTag(doc, 'HR')).toBe('HR-1');
  });

  it('donne un préfixe propre à chaque sorte de volet', () => {
    let doc = createDocument();
    for (const kind of ['balancing', 'motorized', 'backdraft', 'fire']) {
      doc = addDevice(doc, damper(p(0, 0), kind));
    }
    expect(doc.elements.map((e) => e.tag)).toEqual(['VB-1', 'VM-1', 'VAR-1', 'VCF-1']);
  });
});

describe('géométrie des blocs', () => {
  it('passe du repère monde au repère local et inversement', () => {
    const at = p(1000, 500);
    const world = p(1100, 700);
    for (const rotation of [0, 90, 180, 270]) {
      const back = toWorld(toLocal(world, at, rotation), at, rotation);
      expect(back.x).toBeCloseTo(world.x);
      expect(back.y).toBeCloseTo(world.y);
    }
    // Pivoté de 90° (sens horaire à l'écran), l'axe local x pointe vers le bas.
    const local = toLocal(p(1000, 600), at, 90);
    expect(local.x).toBeCloseTo(100);
    expect(local.y).toBeCloseTo(0);
  });

  it('mesure la distance à une sonde depuis son contour', () => {
    const s = { ...sensor(p(0, 0)), tag: 'T-1' };
    expect(deviceDistance(s, p(50, 0))).toBe(0);
    expect(deviceDistance(s, p(250, 0))).toBeCloseTo(100);
  });

  it('tient compte de la rotation et du manchon d’entrée d’une VAV', () => {
    const box = { ...vav(p(0, 0), { rotation: 90 }), tag: 'VAV-1' };
    const half = vavBodyHalf(box.inlet);
    // Pivotée de 90°, la longueur de la boîte est verticale.
    expect(deviceDistance(box, p(0, half.x - 10))).toBe(0);
    expect(deviceDistance(box, p(half.x - 10, 0))).toBeGreaterThan(0);
    // Le bout du manchon est au-dessus (axe local x négatif → vers le haut).
    const inlet = vavInletPoint(box);
    expect(inlet.x).toBeCloseTo(0);
    expect(inlet.y).toBeLessThan(-half.x);
    expect(deviceDistance(box, inlet)).toBeCloseTo(0);
  });

  it('sélectionne un bloc posé sur un câble plutôt que le câble', () => {
    let doc = addWire(createDocument(), p(-1000, 0), p(1000, 0));
    doc = addDevice(doc, sensor(p(0, 0)));
    expect(hitTest(doc, p(0, 0), 20)).toBe(2);
    expect(hitTest(doc, p(-800, 5), 20)).toBe(1);
  });

  it('offre le centre des blocs comme point d’accrochage pour le câblage', () => {
    const doc = addDevice(createDocument(), sensor(p(300, 400)));
    expect(snapPoints(doc)).toEqual([p(300, 400)]);
  });

  it('ignore un câble de longueur nulle', () => {
    const doc = createDocument();
    expect(addWire(doc, p(1, 1), p(1, 1))).toBe(doc);
  });
});

describe('fichiers', () => {
  it('relit un plan de contrôle à l’identique', () => {
    let doc = createDocument();
    doc = addDevice(doc, sensor(p(0, 0), 'humidity'));
    doc = addDevice(doc, { type: CtrlType.THERMOSTAT, at: p(10, 10) });
    doc = addDevice(doc, { type: CtrlType.CONTROLLER, at: p(20, 20) });
    doc = addDevice(doc, vav(p(30, 30), { reheat: 'hydronic', rotation: 180 }));
    doc = addDevice(doc, damper(p(40, 40), 'motorized'));
    doc = addWire(doc, p(0, 0), p(20, 20));
    doc = addWire(doc, p(20, 20), p(40, 40), 'com');
    const { doc: read, skipped } = parsePlan(serializePlan(doc));
    expect(skipped).toBe(0);
    expect(read.elements).toEqual(doc.elements);
  });

  it('écarte les blocs invalides', () => {
    const doc = createDocument();
    const bad = {
      ...doc,
      nextId: 4,
      elements: [
        { id: 1, type: 'sensor', at: p(0, 0), kind: 'constructor', tag: 'T-1' },
        { id: 2, type: 'vav', at: p(0, 0), rotation: 45, inlet: 200, reheat: 'none', tag: 'VAV-1' },
        { id: 3, type: 'damper', at: p(0, 0), rotation: 0, kind: 'fire', width: 300, tag: '' },
        { id: 4, type: 'control-wire', a: p(0, 0), b: p(10, 0), kind: '120v' },
      ],
    };
    const { doc: read, skipped } = parsePlan(serializePlan(bad));
    expect(read.elements).toEqual([]);
    expect(skipped).toBe(4);
  });

  it('relit un câble tracé avant la distinction 24 V / com', () => {
    const old = {
      ...createDocument(),
      nextId: 2,
      elements: [{ id: 1, type: 'control-wire', a: p(0, 0), b: p(10, 0) }],
    };
    const { doc: read, skipped } = parsePlan(serializePlan(old));
    expect(skipped).toBe(0);
    expect(read.elements).toEqual(old.elements);
  });
});

describe('liste des points', () => {
  it('compte les points par bloc, triés par étiquette', () => {
    let doc = createDocument();
    for (let i = 0; i < 10; i += 1) doc = addDevice(doc, vav(p(i * 1000, 0)));
    doc = addDevice(doc, vav(p(0, 3000), { reheat: 'electric' }));
    doc = addDevice(doc, sensor(p(0, 5000), 'occupancy'));
    doc = addDevice(doc, damper(p(0, 6000), 'balancing'));
    doc = addDevice(doc, damper(p(0, 7000), 'motorized'));
    doc = addDevice(doc, { type: CtrlType.THERMOSTAT, at: p(0, 8000) });

    const { rows, totals } = pointsList(doc);
    const tags = [...new Set(rows.map((r) => r.tag))];
    expect(tags).toEqual([
      'OCC-1',
      'TH-1',
      'VAV-1',
      'VAV-2',
      'VAV-3',
      'VAV-4',
      'VAV-5',
      'VAV-6',
      'VAV-7',
      'VAV-8',
      'VAV-9',
      'VAV-10',
      'VAV-11',
      'VM-1',
    ]); // le volet de balancement n'a aucun point
    // 11 VAV × (débit EA + volet SA), réchauffage électrique (SN + EA soufflage),
    // occupation (EN), volet motorisé (SN + EN), thermostat (2 EA).
    expect(totals).toEqual({ EA: 11 + 1 + 2, SA: 11, EN: 2, SN: 2 });
  });

  it('exporte en CSV avec « ; » et échappe les champs', () => {
    const doc = addDevice(createDocument(), { ...sensor(p(0, 0)), tag: 'T;1' });
    const csv = pointsListCsv(doc).split('\n');
    expect(csv[0]).toBe('Étiquette;Équipement;Type;Description');
    expect(csv[1]).toBe('"T;1";Sonde – Température;EA;Température');
    expect(csv).toContain('Total;;EA;1');
  });
});

describe('outils', () => {
  const ctx = (doc, point, options) => {
    const committed = [];
    return {
      committed,
      ctx: {
        doc,
        input: { raw: point, point, onEndpoint: false, spacing: { minor: 100, major: 1000 } },
        tolerance: 20,
        options,
        session: {},
        commit: (next) => committed.push(next),
      },
    };
  };

  it('ajoute un onglet Contrôle après Architecture et Ventilation', () => {
    expect(getDomains().map((d) => d.id)).toEqual(['architecture', 'ventilation', 'controle', 'annotation']);
    expect(domainOfTool('vav')).toBe('controle');
  });

  it('pose une VAV avec les options par défaut et en montre l’aperçu étiqueté', () => {
    const tool = findTool('vav');
    const options = defaultOptions(tool);
    const { ctx: c, committed } = ctx(createDocument(), p(1000, 2000), options);
    expect(tool.preview(c).elements[0]).toMatchObject({ type: 'vav', tag: 'VAV-1', at: p(1000, 2000) });
    tool.click(c);
    expect(committed).toHaveLength(1);
    expect(committed[0].elements[0]).toMatchObject({
      type: 'vav',
      rotation: 0,
      reheat: 'none',
      tag: 'VAV-1',
    });
  });

  it('trace le câblage point à point', () => {
    const tool = findTool('control-wire');
    let doc = createDocument();
    const session = {};
    const step = (point) => {
      const { ctx: c, committed } = ctx(doc, point, {});
      c.session = session;
      tool.click(c);
      if (committed.length) doc = committed[0];
    };
    step(p(0, 0));
    step(p(1000, 0));
    step(p(1000, 1000));
    expect(doc.elements.map((e) => [e.a, e.b])).toEqual([
      [p(0, 0), p(1000, 0)],
      [p(1000, 0), p(1000, 1000)],
    ]);
  });

  it('trace du 24 V par défaut, ou de la communication au choix', () => {
    const tool = findTool('control-wire');
    const options = defaultOptions(tool);
    expect(options.kind).toBe('24v');

    const draw = (kind) => {
      const session = { start: p(0, 0) };
      const { ctx: c, committed } = ctx(createDocument(), p(1000, 0), { kind });
      c.session = session;
      expect(tool.preview(c).elements[0].kind).toBe(kind);
      tool.click(c);
      return committed[0].elements[0].kind;
    };
    expect(draw('24v')).toBe('24v');
    expect(draw('com')).toBe('com');
  });
});
