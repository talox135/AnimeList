// Jak se postavám říká. AniList má celá jména, ale hádá se líp jen křestní jméno.
// Výjimky jsou postavy, které všichni znají pod přezdívkou nebo příjmením. Klidně připisujte.
const KNOWN_AS: Record<string, string> = {
  "Izuku Midoriya": "Deku", "Toshinori Yagi": "All Might", "Katsuki Bakugou": "Bakugo", "Shouto Todoroki": "Todoroki", "Shouta Aizawa": "Aizawa",
  "Satoru Gojou": "Gojo", "Suguru Getou": "Geto", "Kento Nanami": "Nanami", "Yuuji Itadori": "Yuji", "Kyoujurou Rengoku": "Rengoku",
  "Mihael Keehl": "Mello", "Nate River": "Near", "L Lawliet": "L", "Ken Kaneki": "Kaneki", "Roy Mustang": "Mustang",
  "Kazuto Kirigaya": "Kirito", "Suguha Kirigaya": "Leafa", "Rika Shinozaki": "Lisbeth", "Ryoutarou Tsuboi": "Klein", "Akihiko Kayaba": "Kayaba",
  "Manjirou Sano": "Mikey", "Ken Ryuuguji": "Draken", "Keisuke Baji": "Baji", "Onsoku no Sonic": "Speed-o'-Sound Sonic", "Bang ": "Bang",
  "Ken Takakura": "Okarun", "Turbo Babaa": "Turbo Granny", "Hitori Gotou": "Bocchi", "Meiko Honma": "Menma", "Naruko Anjou": "Anaru",
  "Shouyou Hinata": "Hinata", "Tobio Kageyama": "Kageyama", "Yuu Nishinoya": "Nishinoya", "Kei Tsukishima": "Tsukishima", "Koushi Sugawara": "Sugawara",
  "Tetsuya Kuroko": "Kuroko", "Taiga Kagami": "Kagami", "Daiki Aomine": "Aomine", "Seijuurou Akashi": "Akashi", "Ryouta Kise": "Kise", "Shintarou Midorima": "Midorima",
  "Yoichi Isagi": "Isagi", "Meguru Bachira": "Bachira", "Rensuke Kunigami": "Kunigami", "Hyouma Chigiri": "Chigiri", "Seishirou Nagi": "Nagi", "Shouei Barou": "Barou",
  "Jin-U Seong": "Jinwoo", "Hae-In Cha": "Cha Hae-In", "Kiyotaka Ayanokouji": "Ayanokoji", "Suzune Horikita": "Horikita", "Kikyou Kushida": "Kushida", "Arisu Sakayanagi": "Sakayanagi", "Honami Ichinose": "Ichinose",
  "Vladilena Milizé": "Lena", "Shinei Nouzen": "Shin", "Theoto Rikka": "Theo", "Aquamarine Hoshino": "Aqua", "Twenty-Fifth Baam": "Bam", "Aguero Agnis Khun": "Khun",
  "Isaac Foster": "Zack", "Liliruca Arde": "Lili", "Yasutora Sado": "Chad", "Kisuke Urahara": "Urahara", "Rakurou Hizutome": "Sunraku",
  "Osamu Dazai": "Dazai", "Ryuunosuke Akutagawa": "Akutagawa", "Doppo Kunikida": "Kunikida", "Akiko Yosano": "Yosano",
  "Shouko Komi": "Komi", "Hitohito Tadano": "Tadano", "Hayase Nagatoro": "Nagatoro", "Miyako Shikimori": "Shikimori", "Anna Yamada": "Yamada", "Kyoutarou Ichikawa": "Ichikawa", "Akito Yamada": "Yamada",
  "Houtarou Oreki": "Oreki", "Eru Chitanda": "Chitanda", "Koyomi Araragi": "Araragi", "Hitagi Senjougahara": "Senjougahara", "Alisa Kujou": "Alya", "Kenichirou Ryuuzaki": "Kencho",
  "Miyuki Shirogane": "Shirogane", "Yuu Ishigami": "Ishigami", "Izumi Miyamura": "Miyamura", "Kyouko Hori": "Hori", "Tadaomi Karasuma": "Karasuma", "Kurokami no Onna": "Black-Haired Woman",
  "Tenshi no Akuma": "Angel Devil", "Bouryoku no Majin": "Violence Fiend",
  "Sonzai X": "Being X", "J.D.  Morrison": "Morrison", "Weak Kingsley": "Kingsley",
  "Shigeo Kageyama": "Mob", "Arataka Reigen": "Reigen", "Teruki Hanazawa": "Teru", "Ekubo": "Dimple", "Kenzou Tenma": "Tenma", "Wolfgang Grimmer": "Grimmer", "Heinrich Runge": "Lunge",
  "Tarou Sakamoto": "Sakamoto", "Yoichi Nagumo": "Nagumo", "Senkuu Ishigami": "Senku", "Makoto Edamura": "Edamura", "Will A. Zeppeli": "Zeppeli", "Robert E. O. Speedwagon": "Speedwagon", "Rudol von Stroheim": "Stroheim",
  "Arechi no Majo": "Witch of the Waste", "Kakashi no Kabu": "Turnip Head", "Bu Lü": "Lü Bu", "Kojirou Sasaki": "Kojiro Sasaki", "Atsuko Kagari": "Akko", "Gin no Kimi": "Silver Lady",
  // Čínská a korejská jména mají na AniListu příjmení až na konci, říká se jim ale celým jménem.
  "Xiu Ye": "Ye Xiu", "Guo Chen": "Chen Guo", "Rou Tang": "Tang Rou", "Mucheng Su": "Su Mucheng", "Shaotian Huang ": "Huang Shaotian",
  "Mingfei Lu": "Lu Mingfei", "Mingze Lu": "Lu Mingze", "Motong Chen": "Chen Motong", "Zihang Chu": "Chu Zihang", "Ling Wang": "Wang Ling", "Rong Sun": "Sun Rong",
  "Ju-Hui Lee": "Joohee", "Jin-A Seong": "Jinah", "Geon-Hui Go": "Go Gunhee", "Jin-Ho Yu": "Jinho",
};
/** Dvouslovná jména, která nejsou jméno a příjmení. */
const WHOLE = new Set(["Zero Two", "Mur Mur", "Psycho Jenny", "All Might", "Pearl Diamond", "Lisa Lisa", "Suzie Q"]);

export function shortName(full: string): string {
  if (KNOWN_AS[full]) return KNOWN_AS[full];
  const n = full.trim().replace(/\s+/g, " ");
  // „Haruki no Haha“ (Harukiho máma) by po zkrácení byl někdo jiný.
  if (WHOLE.has(n) || / (no|the|of) /i.test(n) || /^(the|dr|mr|mrs|miss|king|queen|captain|lord|lady|professor|\d+)\b/i.test(n)) return n;
  return n.split(" ")[0];
}
