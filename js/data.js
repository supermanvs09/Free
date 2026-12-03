/* =========================================================================
   NEELARYAN — all site content lives here.
   Change a price, a dish, opening hours or an offer here and every section
   (hero table, build-your-table, menu book, booking pre-order) updates.
   ========================================================================= */
window.DATA = {
  brand: {
    name: "Neelaryan",
    tagline: "Crave the goodness.",
    // Opening hours, 24h clock. Used for the "Open now" pill and booking slots.
    // [open, close] per weekday: 0 = Sunday … 6 = Saturday. null = closed.
    hours: {
      0: ["07:00", "23:00"], 1: ["07:00", "23:00"], 2: ["07:00", "23:00"],
      3: ["07:00", "23:00"], 4: ["07:00", "23:00"], 5: ["07:00", "23:30"],
      6: ["07:00", "23:30"]
    },
    // Fill these in — they appear in the footer and booking card.
    address: "Your café address, City",
    phone: "",            // e.g. "+91 98xxxxxxx" — enables the call button
    whatsapp: "",         // e.g. "9198xxxxxxxx" — sends bookings to WhatsApp
    instagram: "",        // e.g. "https://instagram.com/neelaryan"
    // Where the ordering app (the app/ folder) is deployed, e.g. "https://order.neelaryan.in".
    // When set, the footer shows "Order from your table" and "Staff login" links.
    appUrl: ""
  },

  /* ---- The full menu (from the printed menu) ---------------------------- */
  menu: [
    { id: "brews", no: 1, title: "Tea, Coffee & Refreshments", short: "Hot Brews",
      blurb: "Everyday favourites · start your visit with something refreshing",
      items: [
        ["Classic Tea", 20], ["Ginger Tea", 20], ["Elaichi Tea", 20], ["Mint Tea", 20],
        ["Black Tea", 20], ["Green Tea", 30], ["Ragi Java", 40], ["Classic Hot Coffee", 40],
        ["Espresso - Double Shot", 69], ["Cappuccino", 89], ["Café Latte", 99], ["Café Mocha", 109]
      ] },
    { id: "soda", no: 2, title: "Soda Bar & Coolers", short: "Soda Bar",
      blurb: "Customise your soda with sweet, salted or masala flavours",
      items: [
        ["Salt/Sugar Soda", 39], ["Masala Soda", 49], ["Jeera Soda", 49], ["Lemon Soda", 49],
        ["Orange Soda", 49], ["Mint Soda", 49], ["Rose Soda", 59], ["Strawberry Soda", 59],
        ["Mango Soda", 59], ["Green Apple Soda", 69], ["Blueberry Soda", 69], ["Lemon Mint Soda", 69],
        ["Sprite Mint Mojito", 79], ["Blue Lagoon Mocktail", 79]
      ] },
    { id: "iced", no: 3, title: "Iced Coffee & Chocolate Drinks", short: "Iced Coffee",
      blurb: "Pulled hot, poured cold",
      items: [["Classic Cold Coffee", 99], ["Iced Latte", 109], ["Chocolate Cold Coffee", 119], ["Iced Mocha", 129]] },
    { id: "chaat", no: 4, title: "Snacks & Chaat", short: "Snacks & Chaat",
      blurb: "Light, tangy, made fresh",
      items: [
        ["Roasted Chana", 39], ["Black Chana Chaat", 59], ["Peanut Masala Chaat", 59],
        ["Corn Masala Chaat", 69], ["Roasted Chana & Black Chana Salad", 69],
        ["Fresh Vegetable Salad", 79], ["Roasted Flavoured Makhana", 79]
      ] },
    { id: "phata", no: 5, title: "Chat Phata", short: "Chat Phata",
      blurb: "Crunchy Kurkure chaat with fresh vegetables and bold flavours",
      items: [["Peri-Peri Chat Phata", 59], ["Crunchy Peanut Chat Phata", 69]] },
    { id: "eggs", no: 6, title: "Eggs & Omelettes", short: "Eggs",
      blurb: "Farm eggs, cooked to order",
      items: [
        ["Boiled Eggs – 2 Pieces", 25], ["Masala Boiled Eggs – 2 Pieces", 35], ["Plain Omelette", 40],
        ["Onion Omelette", 45], ["Masala Omelette", 50], ["Onion & Tomato Omelette", 60]
      ] },
    { id: "sandwich", no: 7, title: "Sandwiches", short: "Sandwiches",
      blurb: "Toasted golden, pressed to order",
      items: [["Vegetable Sandwich", 79], ["Chocolate Sandwich", 79], ["Egg Sandwich", 89], ["Paneer Sandwich", 109], ["Chicken Sandwich", 129]] },
    { id: "wraps", no: 8, title: "Wraps", short: "Wraps",
      blurb: "Rolled warm, eaten on the go",
      items: [["Egg Bhurji Wrap", 99], ["Paneer Wrap", 119], ["Chicken Shawarma-Style Wrap", 149]] },
    { id: "rice", no: 9, title: "Rice Bowls", short: "Rice Bowls",
      blurb: "Filling meal bowls",
      items: [["Egg Rice Bowl", 119], ["Paneer Rice Bowl", 149], ["Chicken Rice Bowl", 169]] },
    { id: "oats", no: 10, title: "Oats Bowls", short: "Oats Bowls",
      blurb: "Wholesome bowls with fruits, nuts, seeds and protein options",
      items: [
        ["Banana Cinnamon Oats", 99], ["Apple Cinnamon Oats", 119], ["Pomegranate Oats", 129],
        ["Light Dry Fruit Oats", 129], ["Banana Peanut Butter Oats", 129], ["Banana & Dry Fruit Oats", 139],
        ["Chocolate Peanut Butter Oats", 139], ["Dry Fruit & Seeds Oats", 149], ["Plant Protein Oats", 169],
        ["Whey Protein Oats", 179]
      ] },
    { id: "shakes", no: 11, title: "Protein Shakes & Milkshakes", short: "Shakes",
      blurb: "Thick, cold and blended to order",
      note: "Add an ice cream scoop to any eligible milkshake for ₹30 extra.",
      items: [
        ["Vanilla Milkshake", 109], ["Chocolate Milkshake", 109], ["Peanut Butter & Milkmaid Shake", 119],
        ["Banana Smoothie", 129], ["Dates Shake", 129], ["Butterscotch Shake", 129],
        ["Cold Coffee & Chocolate Shake", 129], ["Oreo Milkshake", 129], ["Kesar Badam Shake", 139],
        ["Chocolate Peanut Butter Shake", 149], ["KitKat Shake", 149], ["Pista Shake", 149],
        ["Banana Plant Protein Shake", 169], ["Banana Whey Protein Shake", 169]
      ] },
    { id: "desserts", no: 12, title: "Ice Creams & Signature Desserts", short: "Desserts",
      blurb: "Scoops and sundaes worth saving room for",
      items: [
        ["Vanilla Scoop", 49], ["Chocolate Scoop", 59], ["Butterscotch Scoop", 59], ["Nutty Delight", 119],
        ["Oreo Cookies & Cream", 119], ["Royal Dry Fruit", 139], ["Chocolate Overload", 139],
        ["Chocolate Hazelnut Delight", 149], ["Vanilla Hazelnut Delight", 149]
      ] }
  ],

  /* ---- Hero: 8 signature plates on the rotating table ------------------- */
  signature: [
    { item: "Cappuccino", photo: "cappuccino", name: "Classic", line2: "Cappuccino", cat: "From the brew bar",
      desc: "Double-shot espresso under silky steamed milk, poured into a rosetta and served on the saucer.",
      props: ["cinnamon", "choc", "almond", "cinnamon", "almond", "choc"], inside: ["Espresso", "Steamed milk", "Latte art"] },
    { item: "Masala Boiled Eggs – 2 Pieces", photo: "eggs", name: "Masala", line2: "Boiled Eggs", cat: "Eggs & omelettes",
      desc: "Two farm eggs, halved and dusted with house masala, served with crunchy greens.",
      props: ["egg", "chilli", "tomato", "egg", "ginger", "chilli"], inside: ["Farm eggs", "House masala", "Fresh greens"] },
    { item: "Strawberry Soda", photo: "strawsoda", name: "Strawberry", line2: "Soda", cat: "Soda bar",
      desc: "Crushed strawberry, a squeeze of citrus and fresh mint, topped up with a cold fizz.",
      props: ["strawberry", "cherry", "orange", "strawberry", "cherry", "orange"], inside: ["Strawberry", "Mint", "Soda"] },
    { item: "Light Dry Fruit Oats", photo: "oatsberry", name: "Fruit &", line2: "Oats Bowl", cat: "Oats bowls",
      desc: "Slow-cooked oats topped with fresh fruit, berries, nuts and seeds. Wholesome, warm and filling.",
      props: ["banana", "almond", "strawberry", "banana", "almond", "cherry"], inside: ["Rolled oats", "Fresh fruit", "Nuts & seeds"] },
    { item: "Black Tea", photo: "tea", name: "Black", line2: "Tea", cat: "Everyday favourite",
      desc: "Strong leaves brewed clear and bright — no milk, a little citrus if you like.",
      props: ["orange", "ginger", "cinnamon", "orange", "ginger", "cinnamon"], inside: ["Assam leaves", "Citrus", "Ginger"] },
    { item: "Roasted Chana & Black Chana Salad", photo: "chanasalad", name: "Chana", line2: "Salad", cat: "Snacks & chaat",
      desc: "Roasted and black chana tossed with crunchy vegetables, tangy masala and a squeeze of lime.",
      props: ["tomato", "chilli", "ginger", "tomato", "chilli", "tangerine"], inside: ["Black chana", "Fresh vegetables", "Chaat masala"] },
    { item: "Café Latte", photo: "latte", name: "Café", line2: "Latte", cat: "From the brew bar",
      desc: "A long, silky latte with a smooth espresso base and a heart poured on top.",
      props: ["choc", "cinnamon", "almond", "choc", "cinnamon", "almond"], inside: ["Espresso", "Steamed milk"] },
    { item: "Chocolate Scoop", photo: "icecream", name: "Chocolate", line2: "Scoop", cat: "Ice creams",
      desc: "Rich chocolate ice cream in a crisp waffle cone. Simple, cold, perfect.",
      props: ["choc", "cherry", "almond", "choc", "cherry", "strawberry"], inside: ["Chocolate ice cream", "Waffle cone"] }
  ],

  /* ---- Brew bar combos (sample — edit freely) --------------------------- */
  combos: [
    { tag: "Morning ritual", name: "Masala Omelette + Ginger Tea", items: ["Masala Omelette", "Ginger Tea"], img: "assets/img/eggtoast.jpg", rating: 4.8, price: 59 },
    { tag: "Gym fuel", name: "Whey Protein Oats + Banana Whey Shake", items: ["Whey Protein Oats", "Banana Whey Protein Shake"], img: "assets/img/bowls.jpg", rating: 4.9, price: 299 },
    { tag: "Study break", name: "Paneer Sandwich + Classic Cold Coffee", items: ["Paneer Sandwich", "Classic Cold Coffee"], img: "assets/img/sandwich.jpg", rating: 4.7, price: 179 },
    { tag: "Sweet tooth", name: "Oreo Milkshake + Chocolate Overload", items: ["Oreo Milkshake", "Chocolate Overload"], img: "assets/img/choco.jpg", rating: 4.9, price: 239 }
  ],

  /* ---- Inside Neelaryan (expanding strips) ------------------------------ */
  strips: [
    { name: "The brew bar", img: "assets/img/counter.jpg" },
    { name: "Latte art", img: "assets/img/lattes.jpg" },
    { name: "Shake station", img: "assets/img/oreoshake.jpg" },
    { name: "Toasted to order", img: "assets/img/sandwich.jpg" },
    { name: "Soda bar", img: "assets/img/mojito.jpg" },
    { name: "Chai hour", img: "assets/img/tea.jpg" },
    { name: "Window seats", img: "assets/img/interior.jpg" },
    { name: "Breakfast bowls", img: "assets/img/bowls.jpg" },
    { name: "Long tables", img: "assets/img/hall.jpg" }
  ],

  /* ---- Shake & cooler reel ---------------------------------------------- */
  reel: [
    { name: "Oreo Milkshake", note: "Cookies & cream, whipped", price: 129, img: "assets/img/oreoshake.jpg" },
    { name: "Iced Mocha", note: "Espresso, cocoa, cold milk", price: 129, img: "assets/img/iced.jpg" },
    { name: "Blueberry Soda", note: "Berry fizz over ice", price: 69, img: "assets/img/smoothie.jpg" },
    { name: "Mango Soda", note: "Alphonso, lime, soda", price: 59, img: "assets/img/mango.jpg" },
    { name: "Sprite Mint Mojito", note: "Lime, mint, sparkle", price: 79, img: "assets/img/mojito.jpg" },
    { name: "Orange Soda", note: "Fresh orange, crushed ice", price: 49, img: "assets/img/orange.jpg" },
    { name: "Chocolate Overload", note: "Fudge, brownie, nuts", price: 139, img: "assets/img/choco.jpg" },
    { name: "Banana Smoothie", note: "Banana, dates, honey", price: 129, img: "assets/img/juices.jpg" }
  ],

  /* ---- Offers slider (sample — edit freely) ----------------------------- */
  offers: [
    { kicker: "Every morning · 7 – 10 AM", title: "Breakfast", accent: "Ritual", text: "Any hot brew with an omelette or sandwich — save 15% before ten.", img: "assets/img/latte.jpg", cta: "Build my breakfast" },
    { kicker: "Weekdays · 4 – 7 PM", title: "Happy", accent: "Shakes", text: "A free ice cream scoop on every milkshake. Thick, cold, on us.", img: "assets/img/oreoshake.jpg", cta: "See the shakes" },
    { kicker: "All day · protein menu", title: "Gym", accent: "Fuel", text: "Whey Protein Oats + Banana Whey Shake for ₹299. Made with real fruit.", img: "assets/img/bowls.jpg", cta: "Add to my table" }
  ],

  /* ---- Every day has a mood (sample — edit freely) ---------------------- */
  moods: [
    { day: "Mon", title: "Monday Brew Club", cat: "Coffee", text: "Try a new brew method every week with our baristas.", img: "assets/img/portafilter.jpg" },
    { day: "Tue", title: "Chaat Tuesday", cat: "Street food", text: "Tangy chaat and chat phata specials all evening.", img: "assets/img/bowls.jpg" },
    { day: "Wed", title: "Shake Wednesday", cat: "Shakes", text: "Two shakes, one extra scoop, zero regrets.", img: "assets/img/oreoshake.jpg" },
    { day: "Thu", title: "Study Café", cat: "Quiet hours", text: "Long tables, fast Wi-Fi and refills on tea.", img: "assets/img/interior.jpg" },
    { day: "Fri", title: "Acoustic Evenings", cat: "Live music", text: "Unplugged sets from 7 PM. Bring a friend.", img: "assets/img/cafesign.jpg" },
    { day: "Sat", title: "Slow Brunch", cat: "Brunch", text: "Eggs, oats bowls and lattes till noon.", img: "assets/img/eggtoast.jpg" },
    { day: "Sun", title: "Family Table", cat: "Together", text: "Book the long table for the whole family.", img: "assets/img/hall.jpg" }
  ],

  /* ---- Booking ---------------------------------------------------------- */
  zones: [
    { id: "window", name: "Window seats", img: "assets/img/interior.jpg" },
    { id: "bar", name: "Brew counter", img: "assets/img/counter.jpg" },
    { id: "terrace", name: "Terrace", img: "assets/img/terrace.jpg" },
    { id: "hall", name: "Family hall", img: "assets/img/hall.jpg" }
  ],

  ticker: [
    "Fresh brews from 7 AM", "Protein oats bowls · made to order", "Happy shakes 4 – 7 PM",
    "Soda bar · sweet, salted or masala", "Book the family table", "Crave the goodness"
  ]
};
