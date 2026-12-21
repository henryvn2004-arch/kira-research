import test from 'node:test';
import assert from 'node:assert/strict';
import { sectorOfText } from '../api/_lib/sectors.js';

test('free-text industries fold into the 12 library sectors', () => {
  const want = {
    'Medical equipment (hospital beds)': 'health', 'Pharmaceuticals': 'health', 'In-vitro diagnostics': 'health',
    'Consumer finance (motorcycle hire purchase)': 'finance', 'Banking (micro lending)': 'finance', 'fintech-and-payments': 'finance',
    'Lubricants (construction equipment)': 'auto', 'Commercial vehicles': 'auto', 'Tyres (bus and coach)': 'auto', 'ev': 'auto',
    'Vehicle tracking and fleet management (telematics)': 'logistics', 'Waste management (collection fleets)': 'services',
    'Aluminium building products': 'property', 'Steel construction': 'property', 'real-estate': 'property',
    'Travel and tourism': 'travel', 'MICE / business events': 'travel',
    'IT services': 'tech', 'data centres': 'tech', 'semiconductors': 'tech',
    'Beer': 'food', 'Rice seed': 'food', 'Agricultural machinery': 'food', 'Beverages (powdered drink mixes)': 'food',
    'oil and gas': 'energy', 'Pool and water treatment chemicals': 'energy', 'mining': 'energy',
    'Cosmetics (prestige skincare)': 'consumer', 'Home improvement retail': 'consumer', 'Home appliances': 'consumer',
    'Professional lighting': 'industrial', 'Industrial adhesives': 'industrial', 'Generator sets': 'industrial',
    'Testing, inspection and certification': 'services', 'education': 'services',
  };
  for (const [name, sector] of Object.entries(want)) assert.equal(sectorOfText(name), sector, name);
});

test('unknown and empty names give null', () => {
  assert.equal(sectorOfText(''), null);
  assert.equal(sectorOfText(null), null);
  assert.equal(sectorOfText('state enterprises'), null);
});
