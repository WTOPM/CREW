import { describe, expect, it } from 'vitest';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import {
  lowestBridgeClearanceM,
  matchPilotPort,
  normalizePilotPortName,
  pilotPortHomeCode,
  pilotPicksForSection,
  pplanSailingDirectionsFromPorts,
} from './pplan-pilot-library.util';

function port(partial: Partial<PplanPilotPort> & Pick<PplanPilotPort, 'id' | 'name'>): PplanPilotPort {
  return {
    search: partial.name.toLowerCase(),
    book: 'NP55',
    paragraph: '1.1',
    page: 1,
    position: '',
    lat: null,
    lon: null,
    depthNote: '',
    picks: {
      reporting: [],
      bridges: [],
      traffic: [],
      noGo: [],
      pilotage: [],
      anchorages: [],
    },
    ...partial,
  };
}

describe('pplan pilot library match', () => {
  const ports = [
    port({
      id: 'ham',
      name: 'Hamburg',
      book: 'NP55',
      picks: {
        reporting: [
          {
            stationName: 'Hamburg VTS',
            vhfChannel: '',
            position: '',
            remarks: 'VTS',
            cite: 'NP55 7.113',
          },
        ],
        bridges: [
          {
            name: 'Köhlbrandbrücke',
            position: "53°31.30'N 9°56.40'E",
            verticalClearance: '49',
            horizontalClearance: '',
            cite: 'NP55 7.118',
          },
        ],
        traffic: [],
        noGo: [],
        pilotage: [],
        anchorages: [],
      },
    }),
    port({ id: 'riga', name: 'Rīga', book: 'NP19', search: 'riga' }),
    port({ id: 'kal-havn', name: 'Kalundborg Havn', book: 'NP18' }),
  ];

  it('matches names without diacritics or harbour suffix', () => {
    expect(normalizePilotPortName('Rīga')).toBe('riga');
    expect(matchPilotPort(ports, 'riga')?.id).toBe('riga');
    expect(matchPilotPort(ports, 'Kalundborg')?.id).toBe('kal-havn');
    expect(matchPilotPort(ports, 'Hamburg')?.name).toBe('Hamburg');
  });

  it('takes the Home UN/LOCODE when the pilot port name matches', () => {
    expect(
      pilotPortHomeCode(ports[0]!, [
        { name: 'HAMBURG', code: 'deham' },
        { name: 'Riga', code: 'LVRIX' },
      ]),
    ).toBe('DEHAM');
    expect(pilotPortHomeCode(ports[0]!, [{ name: 'Riga', code: 'LVRIX' }])).toBe('');
  });

  it('builds sailing directions and section picks from both ports', () => {
    const ham = ports[0]!;
    expect(pplanSailingDirectionsFromPorts([ham, ports[1]])).toBe('e-NP19, e-NP55');
    const picks = pilotPicksForSection('bridges', ham, ports[1]!);
    expect(picks).toHaveLength(1);
    expect(picks[0]?.fields['name']).toBe('Köhlbrandbrücke');
    expect(picks[0]?.side).toBe('dep');
  });

  it('reads the lowest bridge clearance, including a lowered leaf', () => {
    expect(lowestBridgeClearanceM(['49', '50 raised / 4.6 lowered'])).toBe('4.6');
  });
});
