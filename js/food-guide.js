/* Food: the diet plan (from "Diet Plan by Coach KA 2025"), tidied up.
   Plain data, no page code: food.js draws it, Today shows the day's line,
   and the app gets a copy (tools/export-framework.mjs -> framework.json "food").
   Your own numbers (weight, height, which plan, weekends, bed time) are not
   here: they live in food_settings (sql/20-food.sql), private to you.
   An item with `shop` can go on the Shopping list in one tap. */
window.WK = window.WK || {};
WK.FOOD = {
  intro: 'Seven rules, a timetable for each weekday, and the numbers for your goal. Pick a plan, set your weekends, and Today shows what to eat and drink, and when.',

  tips: {
    today: 'What to eat and drink today, from your plan. The same line shows on Today.',
    plan: 'Three plans share the same mornings and last meal; they differ in what comes between.',
    rules: 'The seven rules behind every plan.',
    foods: 'Your food list. Tap a food to set its price; “+” puts it on the Shopping list.',
    tea: 'A warm drink for winding down, with the cautions worth knowing.',
    numbers: 'Your calories and protein, carbs and fat, worked out from your own numbers under “You”.'
  },

  rules: [
    { title: 'Water first', text: 'Start the day with a glass or two of water, before anything else. Through the day aim for about 35 ml for each kg you weigh (about 3 litres at 86 kg), and more on training days and hot days. Juice counts, but keep it to a glass or two.' },
    { title: 'Fruit is food', text: 'Make fruit the start of your first meal: a fruit, a fruit salad or a smoothie. It brings fibre, water, vitamins and natural sugar for energy. Whole fruit fills you more than juice.',
      steps: ['A vegetable, like spinach, kale or bok choy', 'Fruit: pineapple and papaya, or banana and mango', 'Nuts or seeds: almonds, chia, flax, pumpkin, sesame or peanuts', 'A boost of turmeric or ginger', 'Plant milk: soy, oat, almond or coconut'],
      stepsTitle: 'Smoothie in five steps' },
    { title: 'Break the fast gently', text: 'The first meal breaks the night’s fast. Make it easy: juice, a smoothie, porridge, soup or tea, then something to chew.' },
    { title: 'Eat what the bull eats', text: 'To be strong as a bull, eat what the bull eats: nuts, seeds, whole grains, berries and vegetables. Most of what you need can come in the first meal of the day.' },
    { title: 'Mostly plants', text: 'Build meals on plants. If you eat meat, fish, eggs or dairy, keep them to the last meal of the day.' },
    { title: 'Avoid CRAP', text: 'Carbonated, Refined, Artificial and Processed: soda, white sugar, sweets, packaged snacks and processed meat.' },
    { title: 'Feed your gut', text: 'Fibre from fruit, vegetables, whole grains, beans and nuts keeps digestion regular and feeds the good bacteria in your gut. Aim for a mix of colours every day.' }
  ],

  // The weekday timetable. Each slot: { key, time, label, days: [Mon..Fri] }.
  // A day's text may be '' (nothing in that slot that day).
  plans: [
    { key: 'A', title: 'Plan A', goal: 'lose', subtitle: 'To lose weight', calories: -500,
      note: 'Light, mostly plants, and the last meal by 7 pm.',
      slots: [
        { key: 'juice', time: '6–8 am', label: 'Juice', days: ['Coconut water', 'Pineapple', 'Watermelon', 'Apple', 'Mango and passion'] },
        { key: 'tea', time: '10–11 am', label: 'Tea', days: ['Moringa', 'Lemon and ginger', 'Turmeric', 'Ginseng', 'Ginkgo'] },
        { key: 'smoothie', time: '1–2 pm', label: 'Smoothie', days: ['Green: spinach or kale, banana, plant milk', 'Fruit: pineapple, papaya, chia', 'Nuts: banana, peanut butter, oat milk', 'Seeds: mango, flax, pumpkin seeds', 'Booster: papaya, turmeric, ginger, soy milk'] },
        { key: 'snack', time: 'Snack', label: 'Trail mix', days: ['Nuts', 'Seeds', 'Dried fruit', 'Nuts and seeds', 'A small treat'] },
        { key: 'last', time: '3–7 pm', label: 'Last meal', days: [
          'Lean meat, matoke, guacamole',
          'Lentils, boiled rice, mixed vegetables',
          'Chicken breast, baked potatoes, guacamole',
          'Beans, sweet potatoes, ratatouille',
          'Fish, oven potato wedges, kachumbari'] }
      ] },
    { key: 'B', title: 'Plan B', goal: 'gain', subtitle: 'To gain mass, with some fat', calories: 500,
      note: 'More food and an extra lunch. Gains come faster, some of it fat.',
      slots: [
        { key: 'juice', time: '6–8 am', label: 'Juice', days: ['Coconut water', 'Pineapple', 'Watermelon', 'Apple', 'Mango and passion'] },
        { key: 'tea', time: '10–11 am', label: 'Tea and porridge, yoghurt or a smoothie', days: ['Moringa', 'Lemon and ginger', 'Turmeric', 'Ginseng', 'Ginkgo'] },
        { key: 'snack', time: 'Snack', label: 'Treat', days: ['Chocolate', 'Ice cream', 'Popcorn', 'Cake', 'Trail mix'] },
        { key: 'lunch', time: '1–2 pm', label: 'Lunch, what you fancy', days: ['Beef', 'Chicken', 'Fish', 'Pizza', 'No lunch'] },
        { key: 'last', time: '3–7 pm', label: 'Last meal', days: [
          'Lean meat, matoke, guacamole',
          'Lentils, boiled rice, mixed vegetables',
          'Chicken breast, baked potatoes, guacamole',
          'Beans, sweet potatoes, ratatouille',
          'Fish, chips, kachumbari'] }
      ] },
    { key: 'C', title: 'Plan C', goal: 'gain', subtitle: 'To gain mass slowly, more muscle than fat', calories: 300,
      note: 'A smaller surplus than B and no junk: slower gains, mostly muscle. Hit your protein every day.',
      slots: [
        { key: 'juice', time: '6–8 am', label: 'Juice', days: ['Coconut water', 'Pineapple', 'Watermelon', 'Apple', 'Mango and passion'] },
        { key: 'tea', time: '10–11 am', label: 'Tea and porridge, yoghurt or a smoothie', days: ['Moringa', 'Lemon and ginger', 'Turmeric', 'Ginseng', 'Ginkgo'] },
        { key: 'snack', time: 'Snack', label: 'Trail mix', days: ['Nuts', 'Seeds', 'Dried fruit', 'Nuts and seeds', 'Dark chocolate and nuts'] },
        { key: 'last', time: '3–7 pm', label: 'Last meal, a big one', days: [
          'Lean meat, matoke, guacamole',
          'Lentils with eggs, boiled rice, mixed vegetables',
          'Chicken breast, baked potatoes, guacamole',
          'Beans with fish or chicken, sweet potatoes, ratatouille',
          'Fish, potatoes, kachumbari'] }
      ] }
  ],

  // Saturday and Sunday: each one is a cheat day or a fast day (set in Settings).
  weekend: {
    cheat: { title: 'Cheat day', icon: '🍕', text: 'Eat what you enjoy, within reason. Still start with water, and still have a last meal by evening.' },
    fast: { title: 'Fast day', icon: '💧', text: 'Water, herbal tea or black coffee until the last meal (3–7 pm), then a normal meal. Skip the fast if you feel unwell or train hard that day.' }
  },

  // The food list, in your own categories (the same as sql/21-food-items.sql,
  // which puts it in your database with prices). Every item can go on the Shopping list.
  groups: [
    { key: 'fruit', title: 'Fruits', icon: '🍌', items: ['Bananas', 'Apples', 'Pears', 'Peaches', 'Mangoes', 'Lemons', 'Limes', 'Papaya', 'Soursop', 'Passion fruit', 'Avocado'] },
    { key: 'veg', title: 'Veggies', icon: '🥬', items: ['Spinach', 'Kale', 'Lettuce', 'Cucumber', 'Cauliflower', 'Broccoli', 'Tomatoes', 'Celery', 'Cabbage', 'Bell peppers', 'Onions', 'Okra', 'Mushrooms', 'Cayenne pepper'] },
    { key: 'grains', title: 'Whole grains', icon: '🌾', items: ['Oats', 'Millet', 'Brown rice', 'Basmati rice', 'Pishori rice', 'Maize'] },
    { key: 'nuts', title: 'Nuts', icon: '🥜', items: ['Almonds', 'Cashews', 'Peanuts', 'Hazelnuts', 'Pistachios', 'Walnuts', 'Macadamia'] },
    { key: 'dried', title: 'Dried fruit', icon: '🍇', items: ['Dates', 'Raisins', 'Figs', 'Apricots', 'Prunes'] },
    { key: 'roots', title: 'Roots', icon: '🥔', items: ['Irish potatoes', 'Sweet potatoes', 'Yams', 'Cassava', 'Carrots'] },
    { key: 'legumes', title: 'Legumes', icon: '🫘', items: ['Kidney beans', 'Garbanzo beans (chickpeas)', 'Black beans', 'Black-eyed peas', 'Red lentils', 'Green lentils', 'Green peas'] },
    { key: 'seeds', title: 'Seeds', icon: '🌻', items: ['Sesame seeds', 'Pumpkin seeds', 'Chia seeds', 'Flax seeds', 'Sunflower seeds'] },
    { key: 'milk', title: 'Plant based milk', icon: '🥛', items: ['Soy milk', 'Coconut milk', 'Almond milk', 'Cashew milk', 'Oat milk'] },
    { key: 'oils', title: 'Oil to use in salad', icon: '🫒', items: ['Olive oil', 'Coconut oil', 'Avocado oil', 'Sesame oil'] },
    { key: 'salt', title: 'Salt', icon: '🧂', items: ['Himalayan pink salt', 'Sea salt', 'Iodized salt'] },
    { key: 'herbs', title: 'Herbs, spices and condiments', icon: '🌿', items: ['Parsley', 'Cilantro', 'Paprika', 'Coriander', 'Cinnamon'] },
    { key: 'sweet', title: 'Sweetener', icon: '🍯', items: ['Stevia', 'Jaggery', 'Honey'] }
  ],

  // The bedtime tea.
  tea: {
    title: 'Bedtime turmeric and ginger tea',
    why: [
      'A warm, caffeine-free drink is a good signal to wind down.',
      'Ginger is known to ease nausea and an unsettled stomach.',
      'Black pepper helps the body take up the curcumin in turmeric.',
      'Lemon adds vitamin C and flavour.'
    ],
    ingredients: [
      { text: '½ tsp turmeric powder (or 1 inch of fresh root)', shop: 'Turmeric' },
      { text: 'A pinch of black pepper', shop: 'Black pepper' },
      { text: '1 inch fresh ginger, sliced (or ½ tsp powder)', shop: 'Ginger' },
      { text: '2 cloves', shop: 'Cloves' },
      { text: '½ lemon, squeezed', shop: 'Lemons' },
      { text: '1½–2 cups water' },
      { text: 'Optional: ½ tsp raw honey, added after it cools a little', shop: 'Honey' }
    ],
    steps: [
      'Bring the water to a boil.',
      'Add the turmeric, ginger, cloves and black pepper.',
      'Simmer on low heat for 10 minutes.',
      'Turn off the heat; add the lemon juice and the honey if you like.',
      'Strain, and sip slowly 30–60 minutes before bed.'
    ],
    when: 'Drink it 30–60 minutes before bed, not right before lying down, so it doesn’t bring on reflux or wake you to pee.',
    cautions: [
      { title: 'Heartburn or reflux', text: 'Lemon and ginger can set it off if you’re prone to it.' },
      { title: 'Blood thinners', text: 'Turmeric, ginger and cloves can add to the effect of blood-thinning medicine. Ask your doctor first if you take it.' },
      { title: 'Upset stomach', text: 'Too much pepper or turmeric can irritate an empty stomach. Keep to the amounts.' },
      { title: 'Waking to pee', text: 'Any drink late can do it. Time it so you’re done an hour before sleep.' }
    ],
    variations: [
      'Add cinnamon for warmth and taste.',
      'Add a splash of coconut or almond milk for a “golden milk”.',
      'On a fast, leave out the honey.',
      'Swap the cloves for cardamom or star anise now and then.'
    ]
  },

  // Foods that protect: well-supported benefits only.
  protect: [
    { name: 'Lower inflammation', examples: 'Oily fish (omega-3), olive oil, nuts, berries, leafy greens' },
    { name: 'Antioxidants', examples: 'Berries, citrus, green tea, colourful vegetables' },
    { name: 'Blood pressure', examples: 'Potassium-rich foods (bananas, potatoes, beans, leafy greens), less salt' },
    { name: 'Cholesterol', examples: 'Oats and barley (beta-glucan), beans, nuts, olive oil' },
    { name: 'Blood sugar', examples: 'Fibre-rich foods: whole grains, beans, vegetables, whole fruit' },
    { name: 'Gut health', examples: 'Fibre from plants, and yoghurt or fermented foods' },
    { name: 'Nausea', examples: 'Ginger' },
    { name: 'Heart', examples: 'Oily fish, nuts, olive oil, whole grains, fruit and vegetables' }
  ],

  // Calories and macros. Your numbers come from food_settings.
  numbers: {
    basics: [
      'A calorie is a unit of energy: what food gives you, and what your body burns.',
      'To build muscle, eat a little more than you burn. To lose fat, eat less. To stay the same, eat what you burn.',
      'Protein 4 kcal a gram, carbs 4, fat 9, alcohol 7.',
      'Weigh your food for a week or two and you’ll learn portions by eye.'
    ],
    activity: [
      { key: 'light', label: 'Light (1–3 workouts a week)', factor: 1.375 },
      { key: 'moderate', label: 'Moderate (3–5 a week)', factor: 1.55 },
      { key: 'active', label: 'Active (6–7 a week)', factor: 1.725 },
      { key: 'very', label: 'Very active (hard training twice a day)', factor: 1.9 }
    ],
    proteinPerKg: { lose: 2.2, gain: 2.0, keep: 1.8 },
    fatPerKg: { lose: 0.8, gain: 1.0, keep: 0.9 },
    // Two big meals a day, following the rules: plants first, animal food in the afternoon meal.
    days: [
      { meal1: 'Oat porridge with peanut butter, banana and chia; fruit to start', meal2: 'Chicken breast (200 g), rice (200 g), avocado, salad with olive oil' },
      { meal1: 'Smoothie: banana, oats, peanut butter, soy milk; a handful of almonds', meal2: 'Fish (200 g), sweet potatoes (250 g), kachumbari, yoghurt' },
      { meal1: 'Fruit salad, then millet porridge with milk and dates', meal2: 'Beef stew (150 g), chapati or rice, beans, greens' },
      { meal1: 'Smoothie: mango, spinach, flax, oat milk; boiled eggs (3)', meal2: 'Lentils with rice, avocado, cabbage, and a glass of milk' },
      { meal1: 'Oats with nuts, raisins and milk; a banana', meal2: 'Chicken thighs (200 g), pasta, olive oil, side salad' },
      { meal1: 'Fruit, then eggs (3), toast (2), beans, avocado', meal2: 'Tilapia (200 g), ugali, sukuma wiki, yoghurt' },
      { meal1: 'Smoothie: banana, peanut butter, chia, milk; trail mix', meal2: 'Chicken curry (200 g), basmati rice, yoghurt' }
    ],
    tips: [
      'Weigh yourself once a week, same day and time.',
      'Gaining: aim for 0.25–0.5 kg a week. Losing: 0.5–1 kg a week.',
      'If your weight doesn’t move for 2–3 weeks, change the calories by about 200.',
      'Cook ahead so the plan is easy to keep.'
    ]
  }
};

// The numbers for a set of settings: { weight_kg, height_cm, birth_year, sex, activity, plan }.
// Mifflin-St Jeor for the calories you burn at rest, times your activity.
WK.foodNumbers = function(s){
  const F = WK.FOOD;
  if (!s || !s.weight_kg) return null;
  const kg = Number(s.weight_kg);
  const water = Math.round(kg * 35 / 100) / 10;   // litres, one decimal
  const plan = F.plans.find(p => p.key === s.plan) || null;
  const goal = plan ? plan.goal : 'keep';
  const out = { water, goal, plan };
  const age = s.birth_year ? new Date().getFullYear() - Number(s.birth_year) : 0;
  if (!s.height_cm || !age) return out;
  const bmr = 10 * kg + 6.25 * Number(s.height_cm) - 5 * age + (s.sex === 'female' ? -161 : 5);
  const act = F.numbers.activity.find(a => a.key === s.activity) || F.numbers.activity[1];
  const burn = Math.round(bmr * act.factor / 10) * 10;
  const eat = burn + (plan ? plan.calories : 0);
  const protein = Math.round(kg * F.numbers.proteinPerKg[goal]);
  const fat = Math.round(kg * F.numbers.fatPerKg[goal]);
  const carbs = Math.max(0, Math.round((eat - protein * 4 - fat * 9) / 4));
  return Object.assign(out, { burn, eat, protein, fat, carbs });
};

// What to eat on a date ('YYYY-MM-DD'): { weekday, kind: 'plan'|'cheat'|'fast'|'none', slots: [{time,label,text}], ... }.
WK.foodDay = function(s, iso){
  const F = WK.FOOD;
  const d = new Date(iso + 'T12:00:00');
  const wd = d.getDay();   // 0 Sunday … 6 Saturday
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' });
  if (!s || !s.plan) return { weekday, kind: 'none', slots: [] };
  if (wd === 0 || wd === 6){
    const kind = (wd === 6 ? s.saturday : s.sunday) === 'fast' ? 'fast' : 'cheat';
    return { weekday, kind, weekend: F.weekend[kind], slots: [] };
  }
  const plan = F.plans.find(p => p.key === s.plan);
  if (!plan) return { weekday, kind: 'none', slots: [] };
  return { weekday, kind: 'plan', plan,
    slots: plan.slots.map(sl => ({ key: sl.key, time: sl.time, label: sl.label, text: sl.days[wd - 1] || '' })).filter(x => x.text) };
};
