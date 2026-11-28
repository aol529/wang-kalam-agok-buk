/* Home's Guide: how to use the tab, and checklists of the fundamentals.
   Plain data, no page code: home.js draws it, and the app gets a copy
   (tools/export-framework.mjs -> framework.json "homeGuide").
   An item with `add` can become a Home line in one tap:
     chores   { name, every }            every = days
     upkeep   { name, every, location? }
     pantry   { name, unit?, low? }      low = running low at
     docs     { title, docKind }         opens the form, to attach the file
     contacts { role }                   opens the form, for the name and number
   An item counts as done when that line exists, or when it's ticked. */
window.WK = window.WK || {};
WK.HOME_GUIDE = {
  intro: 'Home keeps the house running without keeping it all in your head: what to do, when, what you have, where the papers are and who to call. Start with the fundamentals below, then let Due tell you what needs doing.',

  // One line under each view's tabs.
  tips: {
    due: 'Check Due once a day, after the morning plan. Clear the chores, book the upkeep, and send what’s low to Shopping.',
    chores: 'Add the jobs that come back. Tick ✓ when done and the next date sets itself. Leave “every” empty for a one-off.',
    upkeep: 'For the things that break if forgotten. ✓ logs the date, cost and who did it, so you know what the house really costs.',
    pantry: 'Set “running low at” on what you always need. When the count drops to it, one tap puts it on the Shopping list.',
    docs: 'Snap the warranty or receipt the day you buy. Set the end date and Due warns you 90 days before.',
    contacts: 'Save the fundi the day they do good work. Link them to an upkeep item so the right number is one tap away.',
    guide: 'Tick what you already have. “+ Add” puts it in Home with sensible dates you can change.'
  },

  how: [
    { title: 'Due is the daily page', text: 'Chores due today or late, upkeep in the next two weeks, food running low or going off, papers ending within 90 days. If Due is empty, the house is in order.' },
    { title: 'Chores come back by themselves', text: 'Give a chore “every 7 days” and tick it when done: it comes back in a week, counted from the day you did it, not the day it was due. Late chores stay at the top until done.' },
    { title: 'Upkeep keeps a log', text: 'Each ✓ asks the date, the cost and who did it. Over a year that log tells you what the gas, the filter and the generator really cost.' },
    { title: 'Pantry feeds the Shopping list', text: 'Use − and + as you use and buy. Set “running low at” on the essentials, then “Add what’s running low to Shopping” before you go out.' },
    { title: 'Papers live in one place', text: 'Attach a photo or PDF. Warranties and contracts with an end date show on Due 90 days before, while there’s still time to claim or renew.' },
    { title: 'Phone and website are the same Home', text: 'Add on one, it shows on the other. The phone keeps a copy to read with no signal; changes need a connection.' },
    { title: 'Never miss twice', text: 'A late chore is fine once. If it’s late twice, make it smaller or less often: a system you keep beats a perfect one you drop.' }
  ],

  lists: [
    { key: 'clean', title: 'Cleaning that comes back', icon: '🧹',
      why: 'Beyond the Minimum Home Routine on Today: the jobs that slip because nobody sees them get dirty.',
      items: [
        { key: 'sheets', text: 'Change the bed sheets', add: { kind: 'chores', name: 'Change the bed sheets', every: 7 } },
        { key: 'bathroom', text: 'Clean the bathroom and toilet', add: { kind: 'chores', name: 'Clean the bathroom', every: 7 } },
        { key: 'fridge', text: 'Clear out the fridge', add: { kind: 'chores', name: 'Clear out the fridge', every: 7 } },
        { key: 'floors', text: 'Mop the floors', add: { kind: 'chores', name: 'Mop the floors', every: 3 } },
        { key: 'bins', text: 'Wash the bins', add: { kind: 'chores', name: 'Wash the bins', every: 14 } },
        { key: 'windows', text: 'Wash the windows and curtains', add: { kind: 'chores', name: 'Wash the windows and curtains', every: 60 } },
        { key: 'mattress', text: 'Turn the mattress and air the pillows', add: { kind: 'chores', name: 'Turn the mattress', every: 90 } },
        { key: 'declutter', text: 'Declutter one cupboard or drawer', add: { kind: 'chores', name: 'Declutter one cupboard', every: 30 } }
      ] },
    { key: 'upkeep', title: 'Upkeep fundamentals', icon: '🔧',
      why: 'The small jobs that stop big bills: water, gas, power and pests.',
      items: [
        { key: 'gas', text: 'Check the gas cylinder, pipe and regulator for leaks', add: { kind: 'upkeep', name: 'Gas pipe and regulator check', every: 30, location: 'Kitchen' } },
        { key: 'filter', text: 'Change or clean the water filter', add: { kind: 'upkeep', name: 'Water filter', every: 90, location: 'Kitchen' } },
        { key: 'tank', text: 'Clean the water tank', add: { kind: 'upkeep', name: 'Clean the water tank', every: 180 } },
        { key: 'fumigate', text: 'Fumigate for cockroaches, bedbugs and termites', add: { kind: 'upkeep', name: 'Fumigation', every: 90 } },
        { key: 'gutters', text: 'Clear gutters and drains before the rains', add: { kind: 'upkeep', name: 'Gutters and drains', every: 180 } },
        { key: 'power', text: 'Check sockets, switches and the meter box', add: { kind: 'upkeep', name: 'Electrical check', every: 365 } },
        { key: 'plumbing', text: 'Look for leaks under sinks and around the toilet', add: { kind: 'upkeep', name: 'Leak check', every: 90 } },
        { key: 'locks', text: 'Oil the locks, hinges and gate', add: { kind: 'upkeep', name: 'Oil locks and hinges', every: 180 } },
        { key: 'car', text: 'Service the car or motorbike', add: { kind: 'upkeep', name: 'Vehicle service', every: 180 } },
        { key: 'gen', text: 'Run and service the generator (if you have one)', add: { kind: 'upkeep', name: 'Generator service', every: 90 } }
      ] },
    { key: 'pantry', title: 'Pantry essentials', icon: '🧺',
      why: 'Never run out of the basics: set a “running low” level and the list writes itself.',
      items: [
        { key: 'rice', text: 'Rice', add: { kind: 'pantry', name: 'Rice', unit: 'kg', low: 1 } },
        { key: 'flour', text: 'Maize flour', add: { kind: 'pantry', name: 'Maize flour', unit: 'kg', low: 1 } },
        { key: 'wheat', text: 'Wheat flour', add: { kind: 'pantry', name: 'Wheat flour', unit: 'kg', low: 1 } },
        { key: 'oil', text: 'Cooking oil', add: { kind: 'pantry', name: 'Cooking oil', unit: 'L', low: 1 } },
        { key: 'sugar', text: 'Sugar', add: { kind: 'pantry', name: 'Sugar', unit: 'kg', low: 1 } },
        { key: 'salt', text: 'Salt', add: { kind: 'pantry', name: 'Salt', unit: 'packs', low: 1 } },
        { key: 'tea', text: 'Tea leaves or coffee', add: { kind: 'pantry', name: 'Tea leaves', unit: 'packs', low: 1 } },
        { key: 'beans', text: 'Beans or lentils', add: { kind: 'pantry', name: 'Beans', unit: 'kg', low: 1 } },
        { key: 'onions', text: 'Onions and tomatoes', add: { kind: 'pantry', name: 'Onions', unit: 'kg', low: 0.5 } },
        { key: 'water', text: 'Drinking water', add: { kind: 'pantry', name: 'Drinking water', unit: 'L', low: 5 } },
        { key: 'gas-spare', text: 'Cooking gas (know when it’s due)', add: { kind: 'pantry', name: 'Cooking gas', unit: 'cylinders', low: 0 } },
        { key: 'soap', text: 'Bar and dish soap', add: { kind: 'pantry', name: 'Soap', unit: 'bars', low: 2 } },
        { key: 'detergent', text: 'Laundry detergent', add: { kind: 'pantry', name: 'Detergent', unit: 'packs', low: 1 } },
        { key: 'tissue', text: 'Toilet paper', add: { kind: 'pantry', name: 'Toilet paper', unit: 'rolls', low: 4 } },
        { key: 'bags', text: 'Bin bags', add: { kind: 'pantry', name: 'Bin bags', unit: 'packs', low: 1 } }
      ] },
    { key: 'safety', title: 'Safety and emergencies', icon: '🧯',
      why: 'Ready before you need it: when something goes wrong there’s no time to shop.',
      items: [
        { key: 'firstaid', text: 'A first aid kit, restocked', add: { kind: 'upkeep', name: 'Restock the first aid kit', every: 180 } },
        { key: 'extinguisher', text: 'A fire extinguisher or fire blanket in the kitchen', add: { kind: 'upkeep', name: 'Check the fire extinguisher', every: 365, location: 'Kitchen' } },
        { key: 'alarm', text: 'Smoke and gas alarms, batteries tested', add: { kind: 'upkeep', name: 'Test smoke and gas alarms', every: 30 } },
        { key: 'torch', text: 'A torch, spare batteries and candles for blackouts', add: { kind: 'pantry', name: 'Batteries', unit: 'packs', low: 1 } },
        { key: 'powerbank', text: 'A charged power bank' },
        { key: 'cash', text: 'Some emergency cash at home' },
        { key: 'water-store', text: 'Stored water for two or three days' },
        { key: 'keys', text: 'Spare keys with someone you trust' },
        { key: 'exit', text: 'Everyone knows the way out and where to meet' },
        { key: 'numbers', text: 'Emergency numbers saved (999 / 112, the nearest hospital)', add: { kind: 'contacts', role: 'Emergency' } }
      ] },
    { key: 'papers', title: 'Papers to keep safe', icon: '🗂️',
      why: 'One place, a copy on the phone: no searching when you need them, and proof if they’re lost.',
      items: [
        { key: 'id', text: 'ID cards and passports (copies)', add: { kind: 'docs', title: 'ID and passport copies', docKind: 'other' } },
        { key: 'birth', text: 'Birth certificates', add: { kind: 'docs', title: 'Birth certificates', docKind: 'other' } },
        { key: 'kra', text: 'KRA PIN certificate', add: { kind: 'docs', title: 'KRA PIN certificate', docKind: 'other' } },
        { key: 'sha', text: 'Health cover card (SHA / insurance)', add: { kind: 'docs', title: 'Health cover', docKind: 'contract' } },
        { key: 'lease', text: 'Lease, title deed or sale agreement', add: { kind: 'docs', title: 'Lease / title deed', docKind: 'contract' } },
        { key: 'insurance', text: 'Insurance policies (house, car, life)', add: { kind: 'docs', title: 'Insurance policy', docKind: 'contract' } },
        { key: 'logbook', text: 'Vehicle logbook', add: { kind: 'docs', title: 'Vehicle logbook', docKind: 'other' } },
        { key: 'warranties', text: 'Warranties for appliances and electronics', add: { kind: 'docs', title: 'Appliance warranty', docKind: 'warranty' } },
        { key: 'accounts', text: 'Account numbers: power meter, water, internet, bank', add: { kind: 'docs', title: 'Account numbers', docKind: 'other' } },
        { key: 'will', text: 'A will, and who holds it' }
      ] },
    { key: 'people', title: 'People every home needs', icon: '📇',
      why: 'Find the good ones before the emergency, not during it.',
      items: [
        { key: 'plumber', text: 'Plumber', add: { kind: 'contacts', role: 'Plumber' } },
        { key: 'electrician', text: 'Electrician', add: { kind: 'contacts', role: 'Electrician' } },
        { key: 'landlord', text: 'Landlord or caretaker', add: { kind: 'contacts', role: 'Landlord' } },
        { key: 'gas-vendor', text: 'Gas delivery', add: { kind: 'contacts', role: 'Gas delivery' } },
        { key: 'water-vendor', text: 'Water delivery', add: { kind: 'contacts', role: 'Water delivery' } },
        { key: 'fundi', text: 'A general fundi (carpenter, mason, painter)', add: { kind: 'contacts', role: 'Fundi' } },
        { key: 'mechanic', text: 'Mechanic', add: { kind: 'contacts', role: 'Mechanic' } },
        { key: 'doctor', text: 'Doctor or clinic', add: { kind: 'contacts', role: 'Doctor' } },
        { key: 'neighbour', text: 'A neighbour you can call', add: { kind: 'contacts', role: 'Neighbour' } },
        { key: 'security', text: 'Security or the estate office', add: { kind: 'contacts', role: 'Security' } }
      ] }
  ]
};
