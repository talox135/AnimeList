// Ručně psaný obsah pro párty hry. Klidně sem připisujte další řádky, formát je vždycky stejný.

/** Zakázaná slova: [co se popisuje, pět zakázaných slov]. */
export const TABOO: [string, string[]][] = [
  ["Naruto", ["ninja", "liška", "Hokage", "ramen", "Sasuke"]],
  ["Death Note", ["zápisník", "smrt", "jméno", "Light", "jablko"]],
  ["Attack on Titan", ["obr", "zeď", "Eren", "sežrat", "Levi"]],
  ["Goku", ["Dragon Ball", "ocas", "vlasy", "Kamehameha", "síla"]],
  ["Luffy", ["pirát", "guma", "klobouk", "loď", "One Piece"]],
  ["Pikachu", ["pokémon", "žlutý", "blesk", "Ash", "myš"]],
  ["Demon Slayer", ["démon", "meč", "Tanjiro", "sestra", "bedna"]],
  ["Jujutsu Kaisen", ["kletba", "prst", "Gojo", "škola", "Itadori"]],
  ["Saitama", ["pleš", "rána", "hrdina", "plášť", "síla"]],
  ["Chainsaw Man", ["pila", "Denji", "ďábel", "krev", "pes"]],
  ["Tokyo Ghoul", ["maska", "kanibal", "káva", "oko", "Kaneki"]],
  ["Spy x Family", ["špion", "Anya", "rodina", "vrahyně", "myšlenky"]],
  ["Totoro", ["les", "Ghibli", "deštník", "autobus", "velký"]],
  ["Sailor Moon", ["Měsíc", "sukně", "kočka", "princezna", "proměna"]],
  ["My Hero Academia", ["hrdina", "škola", "Deku", "síla", "All Might"]],
  ["Fullmetal Alchemist", ["alchymie", "bratr", "ruka", "kámen", "brnění"]],
  ["Hunter x Hunter", ["lovec", "Gon", "zkouška", "rybář", "Killua"]],
  ["Haikyuu", ["volejbal", "síť", "míč", "výskok", "malý"]],
  ["Blue Lock", ["fotbal", "míč", "vězení", "egoista", "gól"]],
  ["Sword Art Online", ["hra", "virtuální", "Kirito", "helma", "Asuna"]],
  ["Your Name", ["výměna", "tělo", "kometa", "vlak", "film"]],
  ["Evangelion", ["robot", "Shinji", "anděl", "táta", "pilot"]],
  ["Konosuba", ["výbuch", "bohyně", "Kazuma", "fantasy", "žába"]],
  ["Frieren", ["elfka", "kouzlo", "cesta", "hrdina", "dlouho"]],
  ["Re:Zero", ["smrt", "návrat", "Rem", "Subaru", "znovu"]],
  ["Bleach", ["duch", "Ichigo", "meč", "bělidlo", "smrt"]],
  ["Vinland Saga", ["viking", "loď", "pomsta", "farma", "meč"]],
  ["Cyberpunk: Edgerunners", ["implantát", "město", "David", "měsíc", "hra"]],
  ["Violet Evergarden", ["dopis", "ruce", "válka", "psací stroj", "láska"]],
  ["Oshi no Ko", ["idol", "hvězda", "oči", "dvojčata", "zpěv"]],
  ["Assassination Classroom", ["chobotnice", "učitel", "zabít", "třída", "žlutý"]],
  ["No Game No Life", ["hra", "sourozenci", "šachy", "prohra", "svět"]],
  ["Dandadan", ["duch", "mimozemšťan", "babička", "koule", "UFO"]],
  ["Solo Leveling", ["brána", "slabý", "úroveň", "stíny", "lovec"]],
  ["Tsundere", ["stydlivá", "zlá", "láska", "baka", "holka"]],
  ["Isekai", ["jiný svět", "náklaďák", "hrdina", "znovuzrození", "fantasy"]],
  ["Senpai", ["starší", "škola", "všimnout", "kohai", "oslovení"]],
  ["Otaku", ["fanoušek", "anime", "manga", "posedlost", "sbírat"]],
  ["Cosplay", ["kostým", "převlek", "festival", "postava", "paruka"]],
  ["Ramen", ["nudle", "polévka", "Naruto", "japonské", "vejce"]],
  ["Katana", ["meč", "samuraj", "ostrý", "čepel", "japonský"]],
  ["Mecha", ["robot", "obří", "pilot", "stroj", "kov"]],
  ["Opening", ["písnička", "začátek", "přeskočit", "hudba", "anime"]],
  ["Filler", ["zbytečný", "epizoda", "Naruto", "přeskočit", "manga"]],
  ["Chibi", ["malý", "roztomilý", "hlava", "kreslený", "styl"]],
  ["Nindža", ["Japonsko", "černá", "hvězdice", "tichý", "Naruto"]],
  ["Kočičí uši", ["zvíře", "hlava", "holka", "roztomilé", "mňau"]],
  ["Onsen", ["voda", "horký", "koupat", "lázně", "nahý"]],
  ["Plážová epizoda", ["moře", "plavky", "písek", "léto", "meloun"]],
  ["Kamehameha", ["Goku", "vlna", "ruce", "energie", "křičet"]],
];

/** Dokonči hlášku: [začátek, správně, tři vymyšlené konce, odkud je]. České znění je náš volný překlad. */
export const QUOTES: [string, string, [string, string, string], string][] = [
  ["Svoje slovo nikdy neberu zpátky, …", "to je moje nindžská cesta", ["pokud nedostanu ramen", "jen občas o víkendu", "ale peníze ti nevrátím"], "Naruto"],
  ["Vezmu si brambůrek…", "a sním ho!", ["a podělím se", "a zapíšu ho", "a schovám ho pro L"], "Death Note"],
  ["Když nebudeš bojovat, …", "nemůžeš vyhrát", ["můžeš jít domů", "přijde další titán", "Levi se naštve"], "Attack on Titan"],
  ["Stanu se…", "králem pirátů!", ["nejlepším kuchařem", "ministrem financí", "legendou karaoke"], "One Piece"],
  ["Střílet by měli jen ti, …", "kdo jsou připraveni být zastřeleni", ["kdo umí mířit", "kdo zaplatili vstupné", "kdo mají zbrojní pas"], "Code Geass"],
  ["Jsem jen chlápek, který je…", "hrdinou z koníčku", ["celý den ve slevě", "vyhlášený holič", "silnější než tvůj táta"], "One-Punch Man"],
  ["Už se ničeho nebojte. Proč? Protože…", "jsem tady já!", ["je pátek!", "padouch spí", "mám nový oblek"], "My Hero Academia"],
  ["Člověk nemůže nic získat, …", "aniž by nejdřív něco obětoval", ["když vstává v poledne", "pokud nemá bratra", "dokud neumí číst"], "Fullmetal Alchemist"],
  ["Kolik je tisíc minus…", "sedm?", ["dvě stě?", "jedna?", "moje výplata?"], "Tokyo Ghoul"],
  ["Neboj, já jsem…", "nejsilnější", ["taky ztracený", "tvůj učitel", "vždycky pozdě"], "Jujutsu Kaisen (Gojo)"],
  ["Věř ve mě, …", "který věří v tebe!", ["když nevíš kudy kam", "a pošli mi peníze", "a ve svůj vrták"], "Gurren Lagann"],
  ["Co se má stát, …", "to se stane", ["tomu se vyhni", "to si zapiš", "to stojí woolongy"], "Cowboy Bebop"],
  ["Je to přes…", "devět tisíc!", ["celou obrazovku!", "sto epizod!", "můj rozpočet!"], "Dragon Ball Z"],
  ["Ve jménu Měsíce tě…", "potrestám!", ["zdravím!", "nenakrmím!", "pozvu na čaj!"], "Sailor Moon"],
  ["Jsem Megumin a ovládám magii…", "výbuchu!", ["spánku!", "neviditelnosti!", "slevových kuponů!"], "KONOSUBA"],
  ["Nesmím…", "utéct!", ["zaspat!", "brečet!", "zklamat tátu!"], "Neon Genesis Evangelion"],
  ["Je to hrozný den na…", "déšť", ["pohřeb", "opalování", "úklid"], "Fullmetal Alchemist: Brotherhood"],
  ["Chci vědět, co znamená…", "„miluji tě“", ["„přečteno“", "„sbohem, majore“", "„s pozdravem“"], "Violet Evergarden"],
  ["Ty nemáš žádné…", "nepřátele", ["vychování", "zlato", "místo na lodi"], "Vinland Saga"],
  ["Zapal své…", "srdce!", ["ohně!", "lampiony!", "nepřátele!"], "Demon Slayer (Rengoku)"],
  ["El Psy…", "Kongroo", ["Salvador", "Banana", "Kurisu"], "Steins;Gate"],
  ["Omae wa mou…", "shindeiru!", ["kawaii!", "ramen!", "senpai!"], "Hokuto no Ken"],
  ["Myslel sis, že to bude někdo jiný, ale byl jsem to já, …", "Dio!", ["Jotaro!", "tvůj otec!", "Speedwagon!"], "JoJo's Bizarre Adventure"],
  ["Anya má ráda…", "arašídy!", ["školu!", "mrkev!", "vstávání!"], "SPY x FAMILY"],
];

/** Pravda, nebo lež: [tvrzení, platí?, vysvětlení]. */
export const TRUTHS: [string, boolean, string][] = [
  ["Existuje anime o klukovi, který se znovu narodil jako nápojový automat.", true, "Reborn as a Vending Machine, I Now Wander the Dungeon."],
  ["Existuje anime o bývalém šéfovi yakuzy, ze kterého je vzorný manžel v domácnosti.", true, "The Way of the Househusband."],
  ["Existuje anime, kde se závodnice shazují do vody zadkem.", true, "Keijo!!!!!!!!"],
  ["Existuje anime o římském architektovi, který cestuje časem přes lázně.", true, "Thermae Romae."],
  ["Existuje anime o buňkách v lidském těle, které chodí do práce.", true, "Cells at Work!"],
  ["Existuje anime o pandě z kanceláře, která si po práci zpívá death metal.", true, "Aggretsuko. Je to panda červená."],
  ["Existuje anime o pánovi démonů, který pracuje ve fastfoodu.", true, "The Devil is a Part-Timer!"],
  ["Existuje anime o pečení chleba, které je pojaté jako souboje.", true, "Yakitate!! Japan."],
  ["Seriál Sazae-san běží v japonské televizi už od roku 1969.", true, "Je to nejdéle vysílaný animovaný seriál na světě."],
  ["Existuje anime o klucích, kteří se mění v bojovníky lásky v růžových kostýmech.", true, "Cute High Earth Defense Club LOVE!"],
  ["Existuje anime o čtyřletém klukovi, který bydlí sám v bytě.", true, "Kotaro Lives Alone."],
  ["Existuje anime o duchovi, který bydlí na školních záchodech.", true, "Toilet-Bound Hanako-kun."],
  ["Film Cesta do fantazie vyhrál Oscara.", true, "Nejlepší animovaný film, předávání v roce 2003."],
  ["Jméno Ichigo může v japonštině znít jako „jahoda“.", true, "Proto má Bleach tolik vtipů s jahodou."],
  ["Slovo „kawaii“ znamená roztomilý.", true, "A „kowai“ znamená strašidelný. Pozor na to."],
  ["Pokémon vznikl nejdřív jako videohra, až potom jako anime.", true, "Hra vyšla v roce 1996, anime o rok později."],
  ["Existuje anime Profesionální spáč o olympiádě v dřímání.", false, "Vymysleli jsme si ho. Ale koukali bychom."],
  ["Existuje anime Detektiv Lednička, kde vraždy řeší mluvící chladnička.", false, "Čistý výmysl."],
  ["Existuje anime Liga nákupních vozíků o závodech v supermarketu.", false, "Vymyšlené. Zatím."],
  ["Existuje anime Škola pro budoucí semafory.", false, "Ne, tohle fakt ne."],
  ["Existuje anime Sešívačka osudu o válce papírnictví.", false, "Vymyšlené."],
  ["Existuje anime Orchestr vysavačů, kde uklízečky zachraňují vesmír.", false, "Vymyšlené."],
  ["Existuje anime Babička Mecha, kde důchodkyně pilotuje kombajn.", false, "Vymyšlené, ale námět je volný."],
  ["Naruto se jmenuje podle druhu sushi.", false, "Podle narutomaki, rybího koláčku se spirálkou do ramenu."],
  ["Slovo „manga“ znamená v překladu „rychlá kresba tuší“.", false, "Doslova spíš „rozmarné obrázky“."],
  ["Goku váží v Dragon Ballu přesně 9000 kilo.", false, "9000 je slavné číslo jeho bojové síly."],
  ["Slovo „senpai“ se používá pro mladšího spolužáka.", false, "Naopak, pro staršího. Mladší je kóhai."],
  ["Totoro mluví plynule japonsky.", false, "Totoro hlavně řve a vrčí."],
  ["Studio Ghibli založil autor Dragon Ballu.", false, "Založili ho Miyazaki, Takahata a Suzuki."],
  ["Light Yagami našel Death Note v knihovně.", false, "Našel ho ležet na školním dvoře."],
];

/** Škála 1–10: [co znamená 1, co znamená 10]. */
export const SCALES: [string, string][] = [
  ["slaboch", "porazí i boha"],
  ["bezpečný spolubydlící", "do týdne vyhoříte"],
  ["úplný idiot", "génius"],
  ["nudná postava", "ukradne každou scénu"],
  ["andílek", "čisté zlo"],
  ["přeceňované", "podceňované"],
  ["hrozný rodič", "rodič roku"],
  ["půjčil bych mu tisícovku", "neviděl bych ji nikdy"],
  ["na pustém ostrově k ničemu", "s ním přežiju"],
  ["hrozný účes", "ikonický účes"],
  ["na Silvestra usne v deset", "končí na střeše s petardami"],
  ["neuvaří ani vodu", "michelinský kuchař"],
  ["tichý jako myš", "řve celou epizodu"],
  ["přátelství zradí hned", "umře za kamarády"],
  ["mizerný opening", "nikdy nepřeskakuju"],
  ["konec mě zklamal", "dokonalý konec"],
  ["pohoda k večeři", "trauma na celý život"],
  ["ani jedna slza", "brečel jsem jako želva"],
  ["ošklivá animace", "každý snímek na zeď"],
  ["žádná romantika", "samá romantika"],
  ["babičce bych to pustil", "babičce nikdy"],
  ["hrozný řidič", "Initial D"],
  ["neškodný", "chodící katastrofa"],
  ["trapný cosplay", "cosplay snů"],
];

/** Témata na jedno slovo, kde se máte (nebo nemáte) shodnout. */
export const SAME_TOPICS: string[] = [
  "Postava s mečem", "Nejsilnější postava v anime", "Anime, u kterého každý brečel", "Postava s bílými vlasy", "Anime, které viděl úplně každý",
  "Nejlepší holka v anime", "Nejhorší táta v anime", "Postava, která pořád jí", "Postava, která pořád křičí", "Zvíře v anime",
  "Studio, které dělá krásné anime", "Anime film", "Padouch, kterému fandíš", "Postava s brýlemi", "Anime o sportu",
  "Anime s obrovským množstvím dílů", "Jídlo z anime", "Zbraň z anime", "Slavný útok", "Anime ze školy",
  "Postava, která by vyhrála Silvestr", "Postava, se kterou bys nechtěl být ve výtahu", "Mrtvá postava, která chybí", "Učitel z anime", "Anime, které je přeceňované",
  "Japonské slovo, které zná každý", "Postava s maskou", "Slavný pár z anime", "Barva vlasů hlavního hrdiny", "Anime s démony",
];

/** Témata pro bombu a Pět věcí. */
export const TOPICS: string[] = [
  "anime, která mají v názvu barvu", "anime postavy s mečem", "anime o sportu", "anime filmy", "postavy z Naruta", "postavy z Attack on Titan", "postavy z One Piece",
  "pokémoni", "japonská jídla", "japonská slova", "anime s jednoslovným názvem", "anime, kde hrdina na začátku umře", "postavy s bílými vlasy", "postavy s brýlemi",
  "anime ze střední školy", "anime s démony nebo ďábly", "padouši z anime", "anime s roboty", "postavy, které umí létat", "zvířata z anime", "superschopnosti",
  "anime, která mají víc než jednu řadu", "anime od N po Z", "anime začínající na S", "anime začínající na B", "anime na D", "japonská města", "věci, které má v batohu nindža",
  "důvody, proč hrdina křičí", "věci, které uvidíš v každém isekai", "klišé z romantických anime", "co se dělá v plážové epizodě", "příchutě ramenu nebo co do něj patří",
  "věci, které najdeš na Silvestra na stole", "slavné útoky", "postavy, které nosí klobouk nebo čepici", "slavné dvojice z anime", "rozkoukaná a nikdy nedokončená anime",
];

/** Rychlé otázky pro hráče, který nic neslyší. */
export const DEAF: [string, string][] = [
  ["Jaké zvíře je uvězněné v Narutovi?", "liška"], ["Co Naruto nejradši jí?", "ramen"], ["Jakou barvu má Pikachu?", "žlutou"], ["Kolik je dračích koulí?", "sedm"],
  ["Co má Luffy na hlavě?", "slamák"], ["Čím píše Light do zápisníku?", "perem"], ["Jaké ovoce miluje Ryuk?", "jablko"], ["Co chybí Saitamovi?", "vlasy"],
  ["Jaký sport hrají v Haikyuu?", "volejbal"], ["Jaký sport hrají v Blue Locku?", "fotbal"], ["Co má místo hlavy Chainsaw Man?", "pilu"], ["Co sbírá Ash?", "pokémony"],
  ["Co drží Nezuko v puse?", "bambus"], ["Jak se řekne japonsky roztomilý?", "kawaii"], ["Hlavní město Japonska?", "Tokio"], ["Co jezdí v Japonsku nejrychleji?", "vlak"],
  ["Jaká hora je v Japonsku nejvyšší?", "Fudži"], ["Čím se v Japonsku jí?", "hůlkami"], ["Jaké zvíře je Totoro nejvíc podobný?", "zajíc nebo medvěd"], ["Co miluje Anya?", "arašídy"],
  ["Co pije Kaneki v kavárně?", "kávu"], ["Kolik ocasů má Kurama?", "devět"], ["Co hodí hrdinu do jiného světa?", "náklaďák"], ["Kdo pilotuje robota Evangelion?", "Shinji"],
  ["Jakou zbraň má samuraj?", "katanu"], ["Co se kreslí černobíle a čte odzadu?", "manga"], ["Jaké vlasy má Gojo?", "bílé"], ["Co nosí Gojo přes oči?", "pásku"],
  ["Čeho je Luffy král?", "pirátů"], ["Co kvete v Japonsku na jaře?", "sakura"], ["Co se střílí o půlnoci na Silvestra?", "ohňostroj"], ["Co se pije o půlnoci?", "šampaňské"],
  ["Co má Zoro v puse?", "meč"], ["Jaký měsíc je po prosinci?", "leden"], ["Co říká kočka japonsky?", "ňa"], ["Jak se jmenuje pes v Chainsaw Manovi?", "Pochita"],
  ["Co chrání lidi před titány?", "zdi"], ["Co jedí titáni?", "lidi"], ["Jaké zvíře radí Sailor Moon?", "kočka"], ["Kdo nosí dárky?", "Ježíšek"],
];

/** Jediné slovo a kreslení: věci, které se dají popsat i namalovat. */
export const THINGS: string[] = [
  "katana", "ramen", "dračí koule", "titán", "sakura", "nindža", "maska", "lampion", "kočičí uši", "obří robot", "čelenka", "slamák", "zápisník", "motorová pila",
  "suši", "onsen", "hora Fudži", "školní uniforma", "duch", "pirátská loď", "páska přes oko", "drak", "kouzelná hůlka", "princezna", "samuraj", "vlak", "kometa",
  "arašídy", "klec", "kimono", "hůlky", "pokéball", "volejbal", "démon", "upír", "slime", "náklaďák", "ohňostroj", "petarda", "bento", "deštník", "křídla", "portál", "zeď", "chobotnice",
];

/** Pozpátku: krátké hlášky, které jde říct jedním dechem. */
export const PHRASES: string[] = [
  "Kamehameha", "Itadakimasu", "Oheň a led", "Naruto běží", "Dej mi ramen", "Já jsem hrdina", "Ohajó gozaimasu", "Baka baka", "Mám hlad", "Pikaču, volím si tebe",
  "Nani", "Senpai, všimni si mě", "Kawaii neko", "Šťastný nový rok", "Tři, dva, jedna, teď", "Sugoi", "Dračí koule", "Král pirátů", "Proměna", "Kočka leze dírou",
  "Arigató", "Kdo má petardy", "Já to nevzdám", "Uzumaki",
];

/** Kontakt: jednoslovná tajná slova. */
export const CONTACT_WORDS: string[] = [
  "katana", "samuraj", "kimono", "sakura", "nindža", "karaoke", "manga", "titan", "upír", "robot", "ohňostroj", "petarda", "zápisník", "chobotnice", "princezna",
  "kouzelník", "alchymie", "volejbal", "detektiv", "chameleon", "lampion", "kometa", "pirát", "hrdina", "náklaďák", "kocour", "šampaňské", "půlnoc", "zmrzlina", "tygr",
];
