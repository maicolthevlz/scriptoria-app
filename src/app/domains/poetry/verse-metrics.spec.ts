import { describe, expect, it } from 'vitest';

import {
  metreName,
  metreRange,
  rhymeKey,
  rhymesWith,
  scanPoem,
  scanVerse,
} from './verse-metrics';

/**
 * Los versos de esta prueba son de la tradición y su medida está fijada desde
 * hace siglos: no hay nada que interpretar. Si el motor dice que un
 * endecasílabo de Garcilaso tiene doce sílabas, el motor está mal.
 *
 * Es la única forma honesta de comprobar esto. Inventar versos de prueba y
 * contarlos yo mismo sería medir mi implementación contra mi propia idea de
 * lo que hace, que es exactamente cómo se escribe un test que no prueba nada.
 */

const mide = (verso: string) => scanVerse(verso).metre;

describe('el endecasílabo', () => {
  it('mide once en Garcilaso', () => {
    // «Cuando me paro a contemplar mi estado» — Soneto I.
    expect(mide('Cuando me paro a contemplar mi estado')).toBe(11);
  });

  it('mide once aunque acabe en aguda', () => {
    // «y a ver los pasos por dó me han traído» son once; la sinalefa manda.
    expect(mide('y a ver los pasos por do me han traído')).toBe(11);
  });

  it('mide once en Quevedo', () => {
    // «Cerrar podrá mis ojos la postrera».
    expect(mide('Cerrar podrá mis ojos la postrera')).toBe(11);
  });

  it('mide once en Lope', () => {
    expect(mide('Un soneto me manda hacer Violante')).toBe(11);
  });
});

describe('el octosílabo', () => {
  it('mide ocho en el romance', () => {
    // «Que por mayo era, por mayo» — Romance del prisionero.
    expect(mide('Que por mayo era por mayo')).toBe(8);
  });

  it('mide ocho acabando en aguda, con una sílaba escrita menos', () => {
    // «El barco sobre la mar» — Lorca. Siete sílabas escritas y ocho métricas.
    const scan = scanVerse('El barco sobre la mar');
    expect(scan.ending).toBe('AGUDA');
    expect(scan.rawSyllables).toBe(7);
    expect(scan.metre).toBe(8);
  });

  it('la sinalefa puede romper un octosílabo al modernizar el texto', () => {
    // El romance viejo dice «cuando faze la calor» —ocho— y al modernizar la
    // «f» en «h» aparece una sinalefa («do_ha») que se come una sílaba. Es un
    // caso real de por qué la métrica se mide y no se supone.
    expect(scanVerse('cuando faze la calor').metre).toBe(8);
    expect(scanVerse('cuando hace la calor').metre).toBe(7);
  });

  it('mide ocho en Lorca', () => {
    // «Verde que te quiero verde» — Romance sonámbulo.
    expect(mide('Verde que te quiero verde')).toBe(8);
  });
});

describe('la sinalefa', () => {
  it('funde vocal final con vocal inicial', () => {
    // «Cuando_a» es una sola sílaba métrica.
    const scan = scanVerse('Cuando a mirar');
    expect(scan.sinalefas).toBe(1);
  });

  it('salta por encima de la hache, que no suena', () => {
    const scan = scanVerse('la hora');
    expect(scan.sinalefas).toBe(1);
    // «la_ho-ra»: dos sílabas métricas, llana, sin ajuste.
    expect(scan.metre).toBe(2);
  });

  it('no la aplica entre consonante y vocal', () => {
    expect(scanVerse('el árbol').sinalefas).toBe(0);
  });

  it('no la aplica entre vocal y consonante', () => {
    expect(scanVerse('casa blanca').sinalefas).toBe(0);
  });

  it('encadena varias en el mismo verso', () => {
    // «se_ha_ido_a casa»: tres uniones seguidas.
    expect(scanVerse('se ha ido a casa').sinalefas).toBe(3);
  });
});

describe('la ley del acento final', () => {
  it('suma una sílaba si el verso acaba en aguda', () => {
    const scan = scanVerse('el amor llegó');
    expect(scan.ending).toBe('AGUDA');
    expect(scan.metre).toBe(scan.rawSyllables + 1);
  });

  it('no toca nada si acaba en llana', () => {
    const scan = scanVerse('el amor llega');
    expect(scan.ending).toBe('LLANA');
    expect(scan.metre).toBe(scan.rawSyllables);
  });

  it('resta una si acaba en esdrújula', () => {
    const scan = scanVerse('el vuelo del pájaro');
    expect(scan.ending).toBe('ESDRUJULA');
    expect(scan.metre).toBe(scan.rawSyllables - 1);
  });

  it('se apoya en la última palabra tónica, no en una átona', () => {
    // Acaba en «de», que es átona: el acento lo pone «acordarme».
    expect(scanVerse('quiero acordarme de').ending).toBe('LLANA');
  });
});

describe('el nombre de la medida', () => {
  it('nombra los metros de la tradición', () => {
    expect(metreName(8)).toBe('octosílabo');
    expect(metreName(11)).toBe('endecasílabo');
    expect(metreName(14)).toBe('alejandrino');
  });

  it('no se inventa un nombre para lo que no lo tiene', () => {
    expect(metreName(19)).toBe('19 sílabas');
    expect(metreName(0)).toBe('');
  });

  it('separa arte menor de arte mayor por el ocho', () => {
    expect(metreRange(8)).toBe('MENOR');
    expect(metreRange(9)).toBe('MAYOR');
  });
});

describe('la rima', () => {
  it('empieza en la vocal tónica, no en la última sílaba', () => {
    // De «canción» rima «ón», no «ción».
    expect(rhymeKey('canción', 'CONSONANTE')).toBe('on');
  });

  it('reconoce la consonante', () => {
    expect(rhymesWith(scanVerse('viento'), scanVerse('lamento'))).toBe('CONSONANTE');
  });

  it('reconoce la asonante cuando las consonantes no coinciden', () => {
    // «sombra» y «rosa»: o-a las dos.
    expect(rhymesWith(scanVerse('la sombra'), scanVerse('la rosa'))).toBe('ASONANTE');
  });

  it('no inventa rima donde no la hay', () => {
    expect(rhymesWith(scanVerse('el viento'), scanVerse('la casa'))).toBeNull();
  });

  it('en las esdrújulas la vocal del medio no rima', () => {
    // «pájaro» y «cántaro» riman en asonante: á-o las dos, saltándose la del
    // medio. Al escribir esto puse «ánfora» de pareja y el motor me corrigió:
    // «ánfora» es á-o-a, así que rima con «lágrima», no con «pájaro».
    expect(rhymeKey('pájaro', 'ASONANTE')).toBe('ao');
    expect(rhymeKey('cántaro', 'ASONANTE')).toBe('ao');
    expect(rhymeKey('ánfora', 'ASONANTE')).toBe('aa');
  });

  it('la consonante sí conserva todo', () => {
    expect(rhymeKey('pájaro', 'CONSONANTE')).toBe('ajaro');
  });

  it('en el diptongo decreciente la tónica es la primera vocal', () => {
    // «ai», «ei», «au»: aquí manda la fuerte, que va delante. La rima de
    // «aire» es «-aire» —«desaire», «donaire»—, no «-ire»: si empezara en la
    // `i`, el motor casaría «aire» con «gire», que no riman en nada.
    expect(rhymeKey('aire', 'CONSONANTE')).toBe('aire');
    expect(rhymeKey('peine', 'CONSONANTE')).toBe('eine');
    expect(rhymesWith(scanVerse('el aire'), scanVerse('un desaire'))).toBe('CONSONANTE');
    expect(rhymesWith(scanVerse('el aire'), scanVerse('que gire'))).toBeNull();
  });
});

describe('el poema entero', () => {
  const soneto = [
    'Un soneto me manda hacer Violante',
    'que en mi vida me he visto en tal aprieto',
    'catorce versos dicen que es soneto',
    'burla burlando van los tres delante',
  ].join('\n');

  it('cuenta versos y estrofas', () => {
    const poema = scanPoem(`${soneto}\n\n${soneto}`);
    expect(poema.verseCount).toBe(8);
    expect(poema.stanzaCount).toBe(2);
  });

  it('no cuenta las líneas en blanco como verso', () => {
    expect(scanPoem('uno\n\n\ndos').verseCount).toBe(2);
  });

  it('saca el metro dominante por mayoría, no por la primera línea', () => {
    // La primera es un octosílabo suelto entre endecasílabos.
    const poema = scanPoem(`Verde que te quiero verde\n${soneto}`);
    expect(poema.dominantMetre).toBe(11);
  });

  it('señala los versos que se salen de la medida', () => {
    const poema = scanPoem(`Verde que te quiero verde\n${soneto}`);
    expect(poema.offMetre).toHaveLength(1);
    expect(poema.offMetre[0].line).toContain('Verde');
  });

  it('anota el esquema de rima en letras', () => {
    // Cuarteto ABBA: «Violante» y «delante» riman; «aprieto» y «soneto» también.
    expect(scanPoem(soneto).rhymeScheme).toBe('ABBA');
  });

  it('usa minúscula en arte menor', () => {
    const romance = 'Que por mayo era por mayo\ncuando hace la calor';
    expect(scanPoem(romance).rhymeScheme).toBe(scanPoem(romance).rhymeScheme.toLowerCase());
  });

  it('no se rompe con un poema vacío', () => {
    const poema = scanPoem('');
    expect(poema.verseCount).toBe(0);
    expect(poema.stanzaCount).toBe(0);
    expect(poema.dominantMetre).toBe(0);
    expect(poema.rhymeScheme).toBe('');
  });
});
