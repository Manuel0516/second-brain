interface Icon {
  /** The outline on a 24×24 grid, softly filled. */
  shape: string
  /** Details drawn on top. */
  lines?: string
}

export const ICONS = {
  clothes: {
    shape: 'M12 11.5 3.3 17.2c-1.4.9-.8 2.8.8 2.8h15.8c1.6 0 2.2-1.9.8-2.8z',
    lines: 'M9.3 6.8A2.7 2.7 0 1 1 13 9.3c-.7.3-1 .8-1 1.5v.7',
  },
  outfits: {
    shape:
      'M9.2 2.5 5 4.4l1.1 3.9 2.1-.6V12h7.6V7.7l2.1.6L19 4.4l-4.2-1.9a2.9 2.9 0 0 1-5.6 0zM8.2 14.5h7.6l.9 7h-3.3L12 17.6l-1.4 3.9H7.3z',
  },
  schedule: {
    shape:
      'M6 5h12a2.5 2.5 0 0 1 2.5 2.5V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V7.5A2.5 2.5 0 0 1 6 5z',
    lines: 'M3.5 10h17M8 3v4M16 3v4M9.3 15.2l1.9 1.9 3.6-3.8',
  },
  archived: {
    shape: 'M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9',
    lines:
      'M4.5 4.5h15a1 1 0 0 1 1 1V8a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1zM10 13h4',
  },
  top: {
    shape:
      'M8.4 3.5 2.8 6.2l1.7 5 3-.9v10.2h9V10.3l3 .9 1.7-5-5.6-2.7a3.8 3.8 0 0 1-7.2 0z',
  },
  bottoms: {
    shape: 'M6.8 3.5h10.4l1.6 17h-4.6L12 11.2 9.8 20.5H5.2z',
    lines: 'M6.5 7.2h11',
  },
  dress: {
    shape:
      'M8.8 3v2.6c0 1.9.8 2.9.8 4.6L5 19.8c4.5 1.6 9.5 1.6 14 0l-4.6-9.6c0-1.7.8-2.7.8-4.6V3c-.3 2-1.5 3.2-3.2 3.2S9.1 5 8.8 3z',
    lines: 'M9.6 10.2h4.8',
  },
  coat: {
    shape:
      'M8.8 3 4.9 5 2.8 15.8l3.2.7V21h12v-4.5l3.2-.7L19.1 5l-3.9-2L12 8.5z',
    lines: 'M12 8.5V21M6 16.5V11M18 16.5V11M8.8 15.5h.01M15.2 15.5h.01',
  },
  shoes: {
    shape:
      'M3 7.2c1.9 1 4.3.7 6-1l1.3-.9c1.3 3.2 3.3 5.3 6.2 6 2.9.7 4.5 1.8 4.5 4.3V17a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17z',
    lines: 'M3 15.2h18M11.3 10l2-1.2M13.6 12.3l1.7-1.5',
  },
  bag: {
    shape:
      'M5.2 8.8h13.6l1.4 10a1.7 1.7 0 0 1-1.7 1.9h-13a1.7 1.7 0 0 1-1.7-1.9z',
    lines: 'M8.5 12V7a3.5 3.5 0 0 1 7 0v5',
  },
  active: {
    shape: 'M5.2 4.5h13.6l2 14h-6.4L12 11.8l-2.4 6.7H3.2z',
    lines: 'M4.7 8h14.6M17 11.5l.7 4.5',
  },
  other: {
    shape:
      'M5.3 4h3.4A1.3 1.3 0 0 1 10 5.3v3.4A1.3 1.3 0 0 1 8.7 10H5.3A1.3 1.3 0 0 1 4 8.7V5.3A1.3 1.3 0 0 1 5.3 4zM15.3 4h3.4A1.3 1.3 0 0 1 20 5.3v3.4a1.3 1.3 0 0 1-1.3 1.3h-3.4A1.3 1.3 0 0 1 14 8.7V5.3A1.3 1.3 0 0 1 15.3 4zM5.3 14h3.4a1.3 1.3 0 0 1 1.3 1.3v3.4A1.3 1.3 0 0 1 8.7 20H5.3A1.3 1.3 0 0 1 4 18.7v-3.4A1.3 1.3 0 0 1 5.3 14zM20 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  },
  hat: {
    shape: 'M3 16v-2.3a7 7 0 0 1 14 0V16z',
    lines:
      'M17 13.3c2.7.2 4.5 1.1 5 2.7h-5M10 6.7V5.2M10 6.7c-1.9 1.9-2.7 4.2-2.7 7',
  },
  socks: {
    shape: 'M8 3h7v9.3l3.9 3.5a2.9 2.9 0 0 1-3.5 4.6l-6.1-4a3 3 0 0 1-1.3-2.5z',
    lines: 'M8 6.5h7M15 12.3c-1.6.3-2.7 1.4-3 3',
  },
  underwear: {
    shape: 'M3.5 5.5h17v5c-3.5.4-5.8 3-6.2 8H9.7c-.4-5-2.7-7.6-6.2-8z',
    lines: 'M3.5 8.5h17',
  },
  glasses: {
    shape:
      'M10 14.5a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 0 1 7.4 0zM21.4 14.5a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 0 1 7.4 0z',
    lines: 'M10 14c1-1.1 3-1.1 4 0M2.8 13.3 5 6.5h1.5M21.2 13.3 19 6.5h-1.5',
  },
  watch: {
    shape: 'M17.2 12a5.2 5.2 0 1 1-10.4 0 5.2 5.2 0 0 1 10.4 0z',
    lines: 'M8.7 8 9.4 3h5.2l.7 5M8.7 16l.7 5h5.2l.7-5M12 9.7V12l1.6 1.1',
  },
  jewelry: {
    shape: 'M8.7 3h6.6L18 6l-6 5.2L6 6z',
    lines: 'M8.6 9a6.3 6.3 0 1 0 6.8 0M6 6h12',
  },
  belt: {
    shape: 'M2.5 9h19v6h-19z',
    lines: 'M7 6.8h7v10.4H7zM10.5 12H14M17.7 12h.01',
  },
  scarf: {
    shape:
      'M7 3.5h10a2 2 0 0 1 2 2V7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5.5a2 2 0 0 1 2-2zM8.5 10h6.5v8.5H8.5z',
    lines: 'M8.5 15.5h6.5M9.5 18.5V21M11.75 18.5V21M14 18.5V21',
  },
  gloves: {
    shape:
      'M7.5 20.5h8.5V15.5l3.4-4a1.7 1.7 0 0 0-2.5-2.3L16 10V7.2a4.25 4.25 0 0 0-8.5 0z',
    lines: 'M7.5 17h8.5',
  },
  suit: { shape: 'M9.3 3h5.4l-1.2 4h-3zM10.5 7h3l2.3 10L12 21l-3.8-4z' },
  boots: {
    shape: 'M7 3h7.5v8.7l4 1.7c1.5.7 2.3 1.8 2.3 3.4v3.7H7z',
    lines: 'M7 17.3h13.8M7 6.5h7.5',
  },
  skirt: {
    shape: 'M7.5 4h9l3.7 14.5c-5 1.9-11.4 1.9-16.4 0z',
    lines: 'M6.7 7.3h10.6M10.2 11l-.9 7.5M13.8 11l.9 7.5',
  },
  sweater: {
    shape:
      'M8.6 3.5 5 5.2 2.3 17.8l3.4.8L7.5 12v8.5h9V12l1.8 6.6 3.4-.8L19 5.2l-3.6-1.7a3.7 3.7 0 0 1-6.8 0z',
    lines: 'M7.5 17.6h9',
  },
  swimwear: {
    shape:
      'M8.3 3v4.3c0 2.2-1.5 2.8-1.5 5.4 0 1.7.5 2.9.5 2.9 2.4.3 3.7 2.2 3.9 5h1.6c.2-2.8 1.5-4.7 3.9-5 0 0 .5-1.2.5-2.9 0-2.6-1.5-3.2-1.5-5.4V3c-.4 2.7-1.8 4.2-3.7 4.2S8.7 5.7 8.3 3z',
  },
  sleepwear: {
    shape: 'M20.3 14.6A8.7 8.7 0 1 1 9.4 3.7a7.2 7.2 0 0 0 10.9 10.9z',
    lines: 'M15.5 4.5h4l-4 4.5h4',
  },
} satisfies Record<string, Icon>

export type IconName = keyof typeof ICONS

/** Starts of words in a category name, English and Spanish. The first match wins, so a name with
 *  two ("Dress shoes", "Swim shorts") gets the more telling one. */
const WORDS: [IconName, RegExp][] = [
  ['swimwear', /(?<!\p{L})(?:swim|bikini|beach|bañador|playa)/iu],
  ['sleepwear', /(?<!\p{L})(?:sleep|pyjama|pajama|lounge|night|pijama)/iu],
  [
    'underwear',
    /(?<!\p{L})(?:under(?!shirt)|lingerie|bras?\b|boxer|briefs|ropa interior|calzoncillo)/iu,
  ],
  ['socks', /(?<!\p{L})(?:sock|tights|stocking|hosiery|calcet)/iu],
  ['hat', /(?<!\p{L})(?:hats?\b|caps?\b|beanie|headwear|gorr|sombrero)/iu],
  ['glasses', /(?<!\p{L})(?:glasses|sunglasses|eyewear|gafas)/iu],
  ['watch', /(?<!\p{L})(?:watch|reloj)/iu],
  [
    'jewelry',
    /(?<!\p{L})(?:jewel|rings?\b|necklace|bracelet|earring|joya|joyer)/iu,
  ],
  ['belt', /(?<!\p{L})(?:belt|cintur)/iu],
  ['scarf', /(?<!\p{L})(?:scarf|scarves|shawl|bufanda)/iu],
  ['gloves', /(?<!\p{L})(?:glove|mitten|guante)/iu],
  [
    'bag',
    /(?<!\p{L})(?:bag|backpack|handbag|purse|tote|bolso|mochila|accessor|accesorio)/iu,
  ],
  ['boots', /(?<!\p{L})(?:boot|botas|botines)/iu],
  [
    'shoes',
    /(?<!\p{L})(?:shoe|sneaker|trainers|footwear|sandal|loafer|heels|zapat|sandalia)/iu,
  ],
  ['suit', /(?<!\p{L})(?:suit|ties?\b|formal|traje|corbata)/iu],
  [
    'active',
    /(?<!\p{L})(?:active|sport|gym|shorts|running|tracksuit|deport)/iu,
  ],
  [
    'bottoms',
    /(?<!\p{L})(?:bottom|trouser|pants|sweatpants|jean|chino|legging|jogger|pantal|vaquero)/iu,
  ],
  ['skirt', /(?<!\p{L})(?:skirt|falda)/iu],
  [
    'coat',
    /(?<!\p{L})(?:outer|coat|overcoat|raincoat|jacket|overshirt|blazer|parka|vest|abrigo|chaqueta|cazadora)/iu,
  ],
  [
    'sweater',
    /(?<!\p{L})(?:sweat|hoodie|knit|jumper|cardigan|pullover|long.?sleeve|jers[eé](?:y|is)|sudadera)/iu,
  ],
  [
    'top',
    /(?<!\p{L})(?:tops?\b|shirt|tshirt|undershirt|tees?\b|blouse|polo|camis)/iu,
  ],
  ['dress', /(?<!\p{L})(?:dress|gown|vestido)/iu],
  ['other', /(?<!\p{L})(?:other|misc|otro)/iu],
]

/** The icon for a category the user named themselves, if the name says what it holds. */
export function categoryIcon(name: string): IconName | undefined {
  return WORDS.find(([, words]) => words.test(name))?.[0]
}
