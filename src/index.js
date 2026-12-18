/**
 * Zero-Cost Multi-Bot Telegram SPM Paper 1 Quiz Bot + Auto-Advance + Save/Resume (/end)
 * + 1 Free Trial Set + Mandatory Google MOE (@moe-dl.edu.my) Auth & Profile Setup (Mini App + Website)
 * + Super-Admin Leaderboard Visibility Toggle (m-10303917@moe-dl.edu.my)
 * + Answer History + Editorial Mistake Review + School/Daerah/State Leaderboard + Completion Card + Admin QC
 *
 * Runtime: Cloudflare Workers + Cloudflare D1
 *
 * Required Secrets (wrangler secret put):
 *   - TELEGRAM_BOT_TOKEN, BIO_BOT_TOKEN, PHY_BOT_TOKEN, SEJ_BOT_TOKEN
 *   - GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *   - Optional: REVIEW_BASE_URL (e.g. https://zyuann.dpdns.org), REVIEW_SECRET, TELEGRAM_WEBHOOK_SECRET, ADMIN_USER_ID
 */

const BOT_CONFIGS = {
  master: {
    key: "master",
    subject: null,
    tokenSecret: "TELEGRAM_BOT_TOKEN",
    username: "spmboosterbot",
  },
  bio: {
    key: "bio",
    subject: "Biology",
    tokenSecret: "BIO_BOT_TOKEN",
    username: "bio_spmboosterbot",
  },
  phy: {
    key: "phy",
    subject: "Physics",
    tokenSecret: "PHY_BOT_TOKEN",
    username: "phy_spmboosterbot",
  },
  sej: {
    key: "sej",
    subject: "Sejarah",
    tokenSecret: "SEJ_BOT_TOKEN",
    username: "sej_spmboosterbot",
  },
};

const SUBJECT_TO_BOT_KEY = {
  Biology: "bio",
  Physics: "phy",
  Sejarah: "sej",
};

const MASTER_SUBJECT_LINKS = [
  { label: "Biology", url: "https://t.me/bio_spmboosterbot?start=quiz" },
  { label: "Physics", url: "https://t.me/phy_spmboosterbot?start=quiz" },
  { label: "Sejarah", url: "https://t.me/sej_spmboosterbot?start=quiz" },
];

const OPTION_LETTERS = ["A", "B", "C", "D"];
const REVIEW_TOKEN_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const AUTH_STATE_TTL_SEC = 60 * 15; // 15 minutes
const ALLOWED_MOE_DOMAIN = "@moe-dl.edu.my";
const SUPER_ADMIN_MOE_EMAIL = "m-10303917@moe-dl.edu.my";
const INTERNAL_TEST_USER_ID = 8847390292;
const INTERNAL_TEST_SCHOOL = {
  code: "INT-TEST",
  name: "[INTERNAL TESTING SCHOOL]",
  state: "Internal Testing",
  daerah: "Internal Testing",
};

const MALAYSIA_SCHOOLS = {"Perak":{"Hilir Perak":[["AEB5168","SMK HORLEY METHODIST"],["AEB5169","SMJK SAN MIN"],["AEB5166","SMK SULTAN ABDUL AZIZ"],["AEA5073","SMK SERI PERAK"],["AEA5074","SMK RAJA MUDA MUSA"],["AEB5167","SMK ST. ANTHONY"],["AEB5170","SMK CONVENT TELUK INTAN"],["AEA5079","SMK SERI SETIA"],["AEA5075","SMK ABDUL RAHMAN TALIB"],["AEA5080","SMK SERI KANDI"],["AEA5076","SMK SULTAN ABDULLAH"],["AEA5077","SMK DATO' SAGOR"],["AEA5078","SMK SUNGAI MANIK"],["AFT5001","SMA AL-ULUM AL-SYAR'IYYAH"],["AHA5001","KOLEJ VOKASIONAL TELUK INTAN"],["ARA5001","SM SAINS TELUK INTAN (SEMESTI)"],["SANMIN-SUWA","SM SAN MIN (SUWA)"]],"Kinta Utara":[["AEB2043","SMK ANDERSON"],["AEB2044","SMK ST. MICHAEL"],["AEB2045","SMK METHODIST (ACS) IPOH"],["AEB2046","SMK PEREMPUAN METHODIST IPOH"],["AEB2047","SMK CONVENT IPOH"],["AEB2048","SMK TARCISIAN CONVENT"],["AEB2049","SMK AVE MARIA CONVENT"],["AEB2050","SMJK SAM TET"],["AEB2051","SMJK POI LAM"],["AEB2052","SMJK YUK CHOY"],["AEB2053","SMJK PEREMPUAN PERAK"],["AEA2041","SMK RAJA PERMAISURI BAINUN"],["AEA2045","SMK RAJA PEREMPUAN IPOH"],["ARA2001","SEKOLAH TUANKU ABDUL RAHMAN (STAR)"],["AEA2054","SMK GUNUNG RAPAT"],["AEA2051","SMK TAMBUN"],["AEA2060","SMK BERCHAM"],["AEA2063","SMK JELAPANG JAYA"],["AEA2048","SMK TASEK DAMAI"],["AEA2056","SMK MENGLEMBU"],["AHA2001","KOLEJ VOKASIONAL IPOH"]],"Kinta Selatan":[["AEB9001","SMK METHODIST (ACS) KAMPAR"],["AEB9002","SMJK PEI YUAN"],["AEA9001","SMK KAMPAR"],["AEA9002","SMK SENTOSA"],["AEA9003","SMK SERI KAMPAR"],["AEA9004","SMK IDRIS SHAH"],["AEA9005","SMK MALIM NAWAR"],["AEA9006","SMK SULTAN YUSSUF"],["AEB9003","SMJK YUK KWAN"],["AEA9007","SMK TOH INDERA WANGSA AHMAD"]],"Larut Matang dan Selama":[["AEB6051","SMK KING EDWARD VII"],["AEB6052","SMK ST. GEORGE TAIPING"],["AEB6053","SMK CONVENT TAIPING"],["AEB6054","SMK TREACHER METHODIST"],["AEB6055","SMJK HUA LIAN"],["AEA6048","SMK DOKTOR BURHANUDDIN"],["AEA6050","SMK KAMUNTING"],["AEA6052","SMK SIMPANG"],["AEA6055","SMK TAMAN TASIK"],["MRSM-TPG","MRSM TAIPING"],["ARA6001","SM SAINS RAJA TUN AZLAN SHAH (SERATAS)"]],"Manjung":[["AEB1027","SMK METHODIST (ACS) SITIAWAN"],["AEB1031","SMJK NAN HWA"],["AEB1032","SMJK DINDINGS"],["AEA1110","SMK SERI MANJUNG"],["AEA1111","SMK DATO' IDRIS"],["AEA1112","SMK AHMAD BOESTAMAM"],["AEA1113","SMK PANGKALAN TLDM"],["AEA1114","SMK CONVENT SITIAWAN"],["AHA1001","KOLEJ VOKASIONAL SERI MANJUNG"]],"Kerian":[["AEB3041","SMK METHODIST PARIT BUNTAR"],["AEB3042","SMJK KRIAN"],["AEA3038","SMK PANGLIMA BUKIT GANTANG"],["AEA3039","SMK SRI KURAU"],["AEA3040","SMK BAGAN SERAI"],["AEA3041","SMK ALOR PONGSU"],["AFT3001","SMKA KERIAN"]],"Kuala Kangsar":[["AEB4072","SMK CLIFFORD KUALA KANGSAR"],["AEB4073","SMJK TSUNG WAH"],["AEB4074","SMJK SHING CHUNG"],["ARA4001","KOLEJ MELAYU KUALA KANGSAR (MCKK)"],["AEA4082","SMK RAJA MUDA MUSA KUALA KANGSAR"],["AEA4083","SMK BUKIT MERCHU"],["AEA4084","SMK TOH MUDA ABDUL AZIZ"],["MRSM-KK","MRSM KUALA KANGSAR"]],"Batang Padang":[["AEA0034","SMK BUYONG ADIL"],["AEA0035","SMK HAMID KHAN"],["AEB0036","SMK SRI TAPAH"],["AEB0037","SMJK CHOONG HUA"],["AEA0038","SMK SYEIKH ABDUL GHANI"],["ARA0001","SM SAINS TAPAH (SESTA)"]],"Muallim":[["AEA0039","SMK KHIR JOHARI TANJONG MALIM"],["AEB0040","SMJK KATHOLIK TANJONG MALIM"],["AEA0041","SMK PROTON CITY"],["AEA0042","SMK SLIM"],["AEA0043","SMK DATO' ZULKIFLI MUHAMMAD"]],"Bagan Datuk":[["AEA5081","SMK HUTAN MELINTANG"],["AEA5082","SMK TUN ABDUL RAZAK SELEKOH"],["AEA5083","SMK SERI MUARA"],["AEA5084","SMK RUNGKUP"],["ARA5002","SM SAINS BAGAN DATOK (SABDA)"],["MRSM-BD","MRSM BAGAN DATUK"]],"Hulu Perak":[["AEA7001","SMK SULTAN IDRIS SHAH II"],["AEA7002","SMK GERIK"],["AEA7003","SMK DATO' AHMAD LENGGONG"],["AEA7004","SMK PENGKALAN HULU"],["MRSM-GRK","MRSM GERIK"],["MRSM-LNG","MRSM LENGGONG"]],"Perak Tengah":[["AEA8001","SMK SULTAN MUZAFAR SHAH I"],["AEA8002","SMK SERI ISKANDAR"],["AEA8003","SMK ISKANDAR SHAH PARIT"],["AEA8004","SMK DATO' ABDUL RAHMAN YAAKUB"],["AFT8001","SMKA SULTAN AZLAN SHAH"],["MRSM-PRT","MRSM PARIT"]]},"Selangor":{"Petaling Perdana":[["BEA8601","SMK SUBANG UTAMA"],["BEA8602","SMK SUBANG JAYA"],["BEA8603","SMK USJ 4"],["BEA8604","SMK USJ 12"],["BEA8605","SMK USJ 13"],["BEA8606","SMK SEAFIELD"],["BEA8607","SMK SEKSYEN 9 SHAH ALAM"],["BEA8608","SMK SEKSYEN 18 SHAH ALAM"],["BEA8609","SMK SULTAN SALAHUDDIN ABDUL AZIZ SHAH"],["BEA8610","SMK PUCHONG UTAMA 1"],["BEA8611","SMK PUSAT BANDAR PUCHONG 1"],["BEA8612","SMK SERI KEMBANGAN"],["BEA8613","SMK BANDAR SUNWAY"]],"Petaling Utama":[["BEB8651","SMJK KATHOLIK PETALING JAYA"],["BEB8652","SMK LA SALLE PJ"],["BEB8653","SMK ASSUNTA"],["BEA8654","SMK DAMANSARA JAYA"],["BEA8655","SMK DAMANSARA UTAMA"],["BEA8656","SMK BANDAR UTAMA DAMANSARA 3"],["BEA8657","SMK BANDAR UTAMA DAMANSARA 4"],["BEA8658","SMK SRI PERMATA"],["BEA8659","SMK KELANA JAYA"],["BEA8660","SMK TAMAN SEA"]],"Klang":[["BEB0102","SMK TINGGI KLANG"],["BEB0103","SMK METHODIST (ACS) KLANG"],["BEB0104","SMK CONVENT KLANG"],["BEB0105","SMK LA SALLE KLANG"],["BEB0106","SMJK CHUNG HWA KLANG"],["BEB0107","SMJK KWANG HUA"],["BEA0108","SMK BUKIT TINGGI KLANG"],["BEA0109","SMK TENGKU AMPUAN RAHIMAH"],["BEA0110","SMK KOTA KEMUNING"],["BRA0101","KOLEJ ISLAM SULTAN ALAM SHAH (KISAS)"]],"Hulu Langat":[["BEB4069","SMJK YU HUA KAJANG"],["BEB4070","SMK TINGGI KAJANG"],["BEB4071","SMK CONVENT KAJANG"],["BEA4601","SMK BANDAR BARU BANGI"],["BEA4602","SMK JALAN EMPAT"],["BEA4603","SMK JALAN TIGA"],["BEA4604","SMK CHERAS PERDANA"],["BEA4605","SMK BANDAR TUN HUSSEIN ONN 2"],["BEA4606","SMK TAMAN JASMIN 2"],["BEA4607","SMK SAUJANA IMPIAN"],["BRA4001","SM SAINS HULU SELANGOR / SMAP KAJANG"]],"Gombak":[["BEA7601","SMK GOMBAK SETIA"],["BEA7602","SMK HILLCREST"],["BEA7603","SMK KEPONG"],["BEA7604","SMK SERI GOMBAK"],["BEA7605","SMK TAMAN MELAWATI"],["BEA7606","SMK BANDAR TASIK PUTERI"],["BEA7607","SMK RAWANG"],["BRA7001","SBPI GOMBAK"],["BRA7002","SBPI RAWANG"]],"Kuala Selangor":[["BEA3074","SMK SULTAN ABDUL AZIZ KUALA SELANGOR"],["BEA3075","SMK SERI TANJONG"],["BEA3076","SMK PUNCAK ALAM"],["BEA3077","SMK SAUSANA UTAMA"],["BRA3001","SM SAINS KUALA SELANGOR (KUSESS)"]],"Kuala Langat":[["BEA1066","SMK TELOK DATOK"],["BEA1067","SMK BANTING"],["BEA1068","SMK METHODIST TELOK DATOK"],["BEA1069","SMK SUNGAI MANGGIS"],["BRA1001","SM SAINS BANTING (BASIS)"]],"Hulu Selangor":[["BEA5061","SMK KUALA KUBU BHARU"],["BEA5062","SMK SYED MASHOR"],["BEA5063","SMK BUKIT SENTOSA"],["BRA5001","SM SAINS HULU SELANGOR (SEMASHUR)"],["MRSM-KKB","MRSM KUALA KUBU BHARU"]],"Sabak Bernam":[["BEA6041","SMK UNGKU AZIZ"],["BEA6042","SMK MUNSHI ABDULLAH SABAK BERNAM"],["BEA6043","SMK SERI BEDENA"],["BRA6001","SBPI SABAK BERNAM"],["MRSM-SB","MRSM SUNGAI BESAR"]],"Sepang":[["BEA9601","SMK SERI SEPANG"],["BEA9602","SMK CYBERJAYA"],["BEA9603","SMK BANDAR BARU SALAK TINGGI"],["BEA9604","SMK DENGKIL"],["BEA9605","SMK SUNGAI PELEK"]]},"WP Kuala Lumpur":{"Bangsar / Pudu":[["WEB0226","SMK VICTORIA (VICTORIA INSTITUTION)"],["WEB0218","SMK METHODIST (L) KUALA LUMPUR"],["WEB0219","SMK METHODIST (P) KUALA LUMPUR"],["WEB0215","SMK CONVENT BUKIT NANAS"],["WEB0222","SMK ST. JOHN"],["WEB0214","SMJK CHONG HWA KUALA LUMPUR"],["WEB0216","SMJK CONFUCIAN"],["WEB0225","SMJK TSUN JIN / SMJK YUK CHAI"],["WEA0211","SMK SERI BINTANG UTARA"],["WEA0212","SMK SERI BINTANG SELATAN"],["WEA0213","SMK AMINUDDIN BAKI KL"],["WEA0214","SMK BUKIT JALIL"],["WEA0215","SMK TAMAN DESA"],["WEA0216","SMK BUKIT BANDARAYA"],["WRA0201","SM SAINS SELANGOR (SMSS)"],["WRA0202","SM SAINS ALAM SHAH (ASIS)"]],"Sentul":[["WEA0221","SMK KEPONG BARU"],["WEA0222","SMK JINJANG"],["WEA0223","SMK MENJALARA"],["WEA0224","SMK SINAR BINTANG"],["WEA0225","SMK SEGAMBUT JAYA"],["WEA0226","SMK MAXWELL"],["WEA0227","SMK SENTUL UTAMA"]],"Keramat":[["WEA0231","SMK PUTERI TITIWANGSA"],["WEA0232","SMK WANGSA MAJU SEKSYEN 2"],["WEA0233","SMK TAMAN SETIAWANGSA"],["WEA0234","SMK SETAPAK INDAH"],["WEA0235","SMK DANAU KOTA"],["WRA0203","SM SAINS SERI PUTERI (SESERI)"]]},"Johor":{"Johor Bahru":[["JEB1001","MAKTAB SULTAN ABU BAKAR (ENGLISH COLLEGE)"],["JEB1002","SMK SULTAN ISMAIL JB"],["JEB1003","SMK AMINUDDIN BAKI JB"],["JEB1004","SMK INFANT JESUS CONVENT JB"],["JEB1005","SMK SIGS (SULTAN IBRAHIM GIRLS SCHOOL)"],["JEA1001","SMK TAMAN UNIVERSITI"],["JEA1002","SMK SKUDAI"],["JEA1003","SMK TAMAN PELANGI"],["JEA1004","SMK DATO' JAAFAR"],["JEA1005","SMK TAMAN SUTERA"],["JRA1001","SEKOLAH TUN FATIMAH (STF)"],["JFT1001","SMKA JOHOR BAHRU"]],"Pasir Gudang":[["JEA1041","SMK PASIR GUDANG"],["JEA1042","SMK SERI ALAM 2"],["JEA1043","SMK TAMAN MOLEK"],["JEA1044","SMK TAMAN JOHOR JAYA 1"],["JEA1045","SMK PERMAS JAYA"],["MRSM-JB","MRSM JOHOR BAHRU"]],"Kulai":[["JEA8001","SMK SULTAN IBRAHIM KULAI"],["JEA8002","SMK INDAHPURA 1"],["JEA8003","SMK BANDAR PUTRA KULAI"],["JEA8004","SMK SENAI"]],"Batu Pahat":[["JEB0015","SMK TINGGI BATU PAHAT"],["JEB0016","SMK CONVENT BATU PAHAT"],["JEA0010","SMK DATO' BENTARA LUAR"],["JEA0011","SMK MUNSHI SULAIMAN"],["JEA0012","SMK SERI GADING"],["JRA0001","SM SAINS BATU PAHAT (SEHEBAT)"],["MRSM-BP","MRSM BATU PAHAT"]],"Kluang":[["JEB2037","SMK TINGGI KLUANG"],["JEA2033","SMK SULTAN ABDUL JALIL"],["JEA2034","SMK TAMAN KLUANG BARAT"],["JRA2001","SM SAINS JOHOR"],["JRA2002","SM SAINS SEMBRONG"]],"Muar":[["JEB5021","SMK TINGGI MUAR"],["JEB5022","SMK CONVENT MUAR"],["JEB5023","SMK ST. ANDREW MUAR"],["JEA5022","SMK SULTAN ABU BAKAR MUAR"],["JEA5023","SMK DATO' SRI AMAR DIRAJA"],["JRA5001","SM SAINS MUAR (SAMURA)"],["MRSM-MUAR","MRSM MUAR"]],"Segamat":[["JEB7029","SMK TINGGI SEGAMAT"],["JEB7030","SMJK SEG HWA"],["JEA7031","SMK DATO' BENTARA DALAM"],["JEA7032","SMK BULOH KASAP"],["JFT7001","SMKA SEGAMAT"]],"Kota Tinggi":[["JEA3036","SMK LAKSAMANA"],["JEA3037","SMK TUN HABAB"],["JEA3038","SMK BANDAR KOTA TINGGI"],["JRA3001","SM SAINS KOTA TINGGI (SAKTI)"]],"Pontian":[["JEA6006","SMK DATO' PENGGAWA BARAT"],["JEA6007","SMK SRI PERHENTIAN"],["JEA6008","SMK BENUT"],["MRSM-PTN","MRSM TUN DR ISMAIL (PONTIAN)"]],"Mersing":[["JEA4034","SMK SRI MERSING"],["JEA4035","SMK MERSING"],["JRA4001","SM SAINS SULTAN ISKANDAR"],["MRSM-MRS","MRSM MERSING"]],"Tangkak":[["JEA9001","SMK LEDANG"],["JEA9002","SMK TUN MAMAT"],["JEA9003","SMK SERI TANGKAK"],["JEB9004","SMJK PEI HWA"]]},"Pulau Pinang":{"Timur Laut":[["PEB1094","SMK PENANG FREE (PENANG FREE SCHOOL)"],["PEB1095","SMK ST. XAVIER"],["PEB1096","SMK METHODIST (L) PULAU PINANG"],["PEB1097","SMK PEREMPUAN METHODIST PULAU PINANG"],["PEB1098","SMK CONVENT GREEN LANE"],["PEB1099","SMK CONVENT LIGHT STREET"],["PEB1100","SMJK CHUNG LING PULAU PINANG"],["PEB1101","SMJK HENG EE"],["PEB1102","SMJK PEREMPUAN CHINA PULAU PINANG"],["PEB1103","SMJK PHOR TAY"],["PEB1104","SMJK UNION"],["PEA1091","SMK BUKIT JAMBUL"]],"Barat Daya":[["PEA3033","SMK BAYAN LEPAS"],["PEA3034","SMK SUNGAI ARA"],["PEA3035","SMK SERI BALIK PULAU"],["PEB3036","SMJK SACRED HEART"],["MRSM-BPN","MRSM BALIK PULAU"]],"Seberang Perai Utara":[["PEB2059","SMJK CHUNG LING BUTTERWORTH"],["PEA2051","SMK DATUK ONN BUTTERWORTH"],["PEA2052","SMK KEPALA BATAS"],["PEA2053","SMK BERTAM INDAH"],["PRA2001","SM SAINS KEPALA BATAS (SAKBA)"],["MRSM-KB","MRSM KEPALA BATAS"]],"Seberang Perai Tengah":[["PEB0042","SMK TINGGI BUKIT MERTAJAM"],["PEB0043","SMJK JIT SIN"],["PEA0001","SMK BUKIT MERTAJAM"],["PEA0002","SMK SEBERANG JAYA"],["PRA0001","SM SAINS TUN SYED SHEH SHAHABUDIN"]],"Seberang Perai Selatan":[["PEA4001","SMK TUNKU ABDUL RAHMAN NIBONG TEBAL"],["PEA4002","SMK SIMPANG EMPAT"],["PEA4003","SMK BANDAR TASEK MUTIARA"],["MRSM-TRK","MRSM TRANSKRIAN"]]},"Kedah":{"Kota Setar":[["KEB2094","KOLEJ SULTAN ABDUL HAMID"],["KEB2095","SMK SULTANAH ASMA"],["KEB2096","SMK ST. MICHAEL ALOR SETAR"],["KEB2097","SMJK KEAT HWA"],["KEA2091","SMK DATO' SYED OMAR"],["KEA2092","SMK TUNKU SOFIAH"],["KRA2001","SM SAINS POKOK SENA"]],"Kuala Muda / Yan":[["KEB3047","SMK IBRAHIM SUNGAI PETANI"],["KEB3048","SMJK SIN MIN SUNGAI PETANI"],["KEA3046","SMK BANDAR SUNGAI PETANI"],["KEA3047","SMK SUNGAI LAYAR"],["KRA3001","SM SAINS SULTAN MOHAMAD JIWA"],["MRSM-MRB","MRSM MERBOK"]],"Kubang Pasu":[["KEA4058","SMK JITRA"],["KEA4059","SMK DARULAMAN"],["KRA4001","SM SAINS KUBANG PASU (KUPSIS)"],["KRA4002","SBPI KUBANG PASU"],["MRSM-KBP","MRSM KUBANG PASU"]],"Kulim / Bandar Baharu":[["KEB5025","SMK SULTAN BADLISHAH"],["KEB5026","SMJK CHIO MIN"],["KEA5023","SMK KULIM"],["KEA5024","SMK TAMAN HI-TECH"],["MRSM-PDRM","MRSM PDRM KULIM"]],"Langkawi":[["KEA6014","SMK MAHSURI"],["KEA6015","SMK TUNKU PUTRA"],["MRSM-LGK","MRSM LANGKAWI"]],"Baling":[["KEA0035","SMK BALING"],["KEA0036","SMK SYED ABU BAKAR"],["MRSM-BLG","MRSM BALING"]],"Padang Terap":[["KEA7018","SMK DATO' SYED AHMAD"],["KEA7019","SMK KUALA NERANG"]],"Pendang":[["KEA8019","SMK PENDANG"],["KEA8020","SMK TANAH MERAH PENDANG"],["MRSM-PDG","MRSM PENDANG"]],"Sik":[["KEA8021","SMK SIK"],["KEA8022","SMK SERI ENGGANG"]]},"Kelantan":{"Kota Bharu":[["DEB1137","MAKTAB SULTAN ISMAIL (SIC)"],["DEB1138","SMK ZAINAB (1)"],["DEB1139","SMK SULTAN ISMAIL KOTA BHARU"],["DEB1140","SMJK CHUNG HWA KOTA BHARU"],["DEA1123","SMK KOTA BHARU"],["DEA1124","SMK KUBANG KERIAN"],["DEA1125","SMK PENGKALAN CHEPA"],["MRSM-PC","MRSM PENGKALAN CHEPA"],["DFT1001","SMKA NAIM LILBANAT"]],"Machang":[["DEA2188","SMK HAMZAH"],["DEA2189","SMK MACHANG"],["DRA2001","SM SAINS MACHANG (SMACH)"]],"Pasir Puteh":[["DEA4286","SMK KAMIL"],["DEA4287","SMK TOK JANGGUT"],["DRA4001","SM SAINS PASIR PUTEH (SCIPP)"]],"Pasir Mas":[["DEA3240","SMK SULTAN IBRAHIM (1)"],["DEA3241","SMK PASIR MAS"],["MRSM-PM","MRSM PASIR MAS"]],"Tanah Merah":[["DEA5416","SMK DATO' MAHMUD PADUKA RAJA (1)"],["DEA5417","SMK TANAH MERAH (1)"]],"Tumpat":[["DEA6357","SMK DATO' BIJI WANGSA"],["DEA6358","SMK TUMPAT"],["MRSM-TMP","MRSM TUMPAT"]],"Bachok":[["DEA0031","SMK BACHOK"],["DEA0032","SMK BADAK"]],"Kuala Krai":[["DEA7419","SMK SULTAN YAHYA PETRA 1"],["DEA7420","SMK KUALA KRAI"],["MRSM-KKR","MRSM KUALA KRAI"]],"Gua Musang":[["DEA8001","SMK TENGKU INDRA PETRA"],["DRA8001","SM SAINS GUA MUSANG (GUAMSS)"]],"Jeli":[["DEA9001","SMK JELI"],["DRA9001","SM SAINS JELI (JESS)"],["MRSM-JELI","MRSM JELI"]]},"Terengganu":{"Kuala Terengganu":[["TEB3091","SMK SULTAN SULAIMAN"],["TEB3092","SMJK CHUNG HWA WEI SIN"],["TEA3083","SMK PADANG MIDIN"],["TEA3084","SMK TENGKU BARIAH"],["TRA3001","SM SAINS SULTAN MAHMUD (SESMA)"],["TRA3002","SM SAINS KUALA TERENGGANU (SESTER)"],["TFT3001","SMKA SHEIKH ABDUL MALEK"],["MRSM-KT","MRSM KUALA TERENGGANU"]],"Kuala Nerus":[["TEA7001","SMK IBRAHIM FIKRI"],["TEA7002","SMK KOMPLEKS GONG BADAK"],["TRA7001","SBPI BATU RAKIT"]],"Kemaman":[["TEA2021","SMK CHUKAI"],["TEA2022","SMK SULTAN ISMAIL KEMAMAN"],["MRSM-KMN","MRSM KEMAMAN"]],"Dungun":[["TEA1029","SMK TENGKU INTAN ZAHARAH"],["TEA1030","SMK SULTAN OMAR"],["TRA1001","SM SAINS DUNGUN (SMSD)"]],"Besut":[["TEA0058","SMK TENGKU MAHMUD"],["TEA0059","SMK NASIRUDDIN SHAH"],["MRSM-BST","MRSM BESUT"],["MRSM-KTB","MRSM KOTA PUTRA"]],"Marang":[["TEA4011","SMK TENGKU LELA SEGARA"],["TEA4012","SMK RUSILA"]],"Hulu Terengganu":[["TEA5036","SMK TENGKU AMPUAN INTAN"],["TRA5001","SM SAINS HULU TERENGGANU (SAHUT)"],["MRSM-KBR","MRSM KUALA BERANG"]],"Setiu":[["TEA6057","SMK TENGKU IBRAHIM"],["TRA6001","SM SAINS SETIU (SAIS)"]]},"Pahang":{"Kuantan":[["CEB4032","SMK SULTAN ABU BAKAR KUANTAN (SABS)"],["CEB4033","SMK ST. THOMAS KUANTAN"],["CEB4034","SMK METHODIST (P) KUANTAN"],["CEA4022","SMK ABDUL RAHMAN TALIB (SMART)"],["CEA4023","SMK AIR PUTIH"],["CEA4024","SMK ALOR AKAR"],["CRA4001","SM SAINS SULTAN HAJI AHMAD SHAH (SEMSAS)"],["CRA4002","SBPI KUANTAN"],["MRSM-KTN","MRSM KUANTAN"]],"Temerloh":[["CEA7063","SMK ABU BAKAR TEMERLOH"],["CEB7064","SMJK HWA LIAN MENTAKAB"],["CRA7001","SBPI TEMERLOH"]],"Bentong":[["CEB0019","SMK SULAIMAN"],["CEB0020","SMJK KATHOLIK BENTONG"],["CEA0014","SMK KETARI"],["MRSM-BTG","MRSM BENTONG"]],"Pekan":[["CEA5053","SMK SULTAN AHMAD PEKAN"],["CRA5001","SBPI TUN ABDUL RAZAK (INSTAR)"],["MRSM-PKN","MRSM TUN ABDUL RAZAK"]],"Raub":[["CEB6026","SMK MAHMUD RAUB"],["CEB6027","SMJK CHUNG CHING"],["CRA6001","SM SAINS TENGKU ABDULLAH (SEMESTA)"]],"Lipis":[["CEB3037","SMK CLIFFORD KUALA LIPIS"],["CEA3036","SMK ORANG KAYA HAJI"],["MRSM-LPS","MRSM TUN GHAZALI SHAFIE"]],"Jerantut":[["CEA2046","SMK JERANTUT"],["CEA2047","SMK PADANG SAUJANA"]],"Maran":[["CEA9059","SMK MARAN"],["CEA9060","SMK JENGKA PUSAT"],["CRA9001","SBPI JENGKA"]],"Rompin":[["CEA8017","SMK ROMPIN"],["MRSM-MZM","MRSM MUADZAM SHAH"]],"Bera":[["CEAA061","SMK BANDAR KERAYONG"],["CEAA062","SMK TRIANG"]],"Cameron Highlands":[["CEA1001","SMK SULTAN AHMAD SHAH CAMERON HIGHLANDS"]]},"Negeri Sembilan":{"Seremban":[["NEB4089","SMK KING GEORGE V"],["NEB4090","SMK ST. PAUL SEREMBAN"],["NEB4091","SMK METHODIST (ACS) SEREMBAN"],["NEB4092","SMJK CHAN WA"],["NEA4088","SMK TUNKU AMPUAN DURAH"],["NEA4089","SMK SEREMBAN 2"],["NRA4001","KOLEJ TUNKU KURSHIAH (TKC)"],["NRA4002","SM SAINS TUANKU MUNAWIR (SASER)"],["NRA4003","SM SAINS PEREMPUAN SEREMBAN (SGS)"],["NRA4004","SDAR (SEKOLAH DATO' ABDUL RAZAK)"]],"Kuala Pilah":[["NEB1081","SMK TUANKU MUHAMMAD"],["NEB1082","SMJK CHUNG HUA KUALA PILAH"],["NRA1001","SM SAINS TUANKU JAAFAR"],["MRSM-KP","MRSM KUALA KLAWANG / SERTING"]],"Port Dickson":[["NEB2054","SMK TINGGI PORT DICKSON"],["NEA2052","SMK RAJA JUMAAT"]],"Rembau":[["NEA3035","SMK UNDANG REMBAU"],["NRA3001","SM SAINS REMBAU (SEMESRA)"]],"Tampin":[["NEA5052","SMK TUNKU BESAR TAMPIN"],["MRSM-GMN","MRSM GEMENCHEH"]],"Jempol & Jelebu":[["NEA6001","SMK BAHAU"],["NRA6001","SBPI JEMPOL"],["MRSM-SRT","MRSM SERTING"]]},"Melaka":{"Melaka Tengah":[["MEB2090","SMK TINGGI MELAKA (MALACCA HIGH SCHOOL)"],["MEB2091","SMK ST. FRANCIS MELAKA"],["MEB2092","SMK METHODIST (ACS) MELAKA"],["MEB2093","SMK INFANT JESUS CONVENT MELAKA"],["MEB2094","SMJK TINGGI CINA MELAKA"],["MEB2095","SMJK KATHOLIK MELAKA"],["MEB2096","SMJK NOTRE DAME CONVENT"],["MEB2097","SMJK YOK BIN"],["MEA2086","SMK GAJAH BERANG"],["MEA2087","SMK MUNSHI ABDULLAH MELAKA"],["MRA2001","SM SAINS MUZAFFAR SYAH (MOZAC)"],["MRSM-TRD","MRSM TERENDAK"]],"Alor Gajah":[["MEA0071","SMK DATO' DOL SAID"],["MEA0072","SMK SULTAN ALAUDDIN"],["MRSM-AG","MRSM ALOR GAJAH"]],"Jasin":[["MEA1060","SMK ISKANDAR SHAH JASIN"],["MEA1061","SMK DATUK BENDAHARA"],["MRA1001","SBPI SELANDAR"],["MRSM-TGB","MRSM TUN GHAFAR BABA"]]},"Perlis":{"Perlis":[["REB0057","SMK DERMA"],["REB0058","SMK PUTRA"],["REA0055","SMK SYED HASSAN"],["REA0056","SMK PERLIS"],["RRA0001","SM SAINS TUANKU SYED PUTRA"],["MRSM-BSR","MRSM BESERI"]]},"Sabah":{"Kota Kinabalu":[["XEB4001","SMK ALL SAINTS KOTA KINABALU"],["XEB4002","SMK LA SALLE TANJUNG ARU"],["XEB4003","SMK ST. FRANCIS CONVENT KK"],["XEB4004","SMJK SHAN TAO"],["XEB4005","SMJK LOK YUK LIKAS"],["XEA4040","SMK LIKAS"],["XEA4041","SMK KOLOMBONG"],["XRA4001","SM SAINS SABAH (SMESH)"],["MRSM-KKB","MRSM KOTA KINABALU"]],"Sandakan":[["XEB2058","SMK ST. MICHAEL SANDAKAN"],["XEB2059","SMJK SUNG SIEW"],["XEA2071","SMK ELOPURA"],["MRSM-SDK","MRSM TUN MOHAMMAD FUAD STEPHENS"]],"Tawau":[["XEB3043","SMK ST. PATRICK TAWAU"],["XEB3044","SMK HOLY TRINITY TAWAU"],["XEA3053","SMK TAWAU"],["MRSM-TWU","MRSM TAWAU"]],"Penampang":[["XEA4128","SMK ST. MICHAEL PENAMPANG"],["XEA4129","SMK BAHANG"],["XEA4130","SMK LIMBANAK"]],"Papar":[["XEA4261","SMK MAJAKIR"],["XEA4262","SMK ST. JOSEPH PAPAR"]],"Lahad Datu":[["XRA3101","SM SAINS LAHAD DATU"],["XEA3101","SMK AGASEH"]],"Keningau":[["XEA1058","SMK KENINGAU"],["XEB1059","SMK ST. FRANCIS XAVIER KENINGAU"]],"Tuaran":[["XEA4301","SMK BADIN"],["XEA4302","SMK TAMPARULI"]],"Beaufort":[["XEA6065","SMK BEAUFORT"],["XEA6066","SMK ST. PAUL BEAUFORT"]],"Semporna":[["XEA3329","SMK DATUK PANGLIMA ABDULLAH"]],"Kudat":[["XEA5001","SMK ABDUL RAHIM KUDAT"]],"Kota Belud":[["XEA5327","SMK ARSHAD"]],"Ranau":[["XEA5401","SMK MAT SALLEH RANAU"]],"Tenom":[["XEA1337","SMK TENOM"]],"Sipitang":[["XEA6201","SMK PENGIRAN OMAR"]],"Tambunan":[["XEA1219","SMK TAMBUNAN"]]},"Sarawak":{"Kuching":[["YEB1201","SMK ST. JOSEPH KUCHING"],["YEB1202","SMK ST. THOMAS KUCHING"],["YEB1203","SMK ST. TERESA KUCHING"],["YEB1204","SMK GREEN ROAD"],["YEB1205","SMK BATU LINTANG"],["YEA1201","SMK BANDAR KUCHING NO. 1"],["YRA1201","SM SAINS KUCHING (SAINSKU)"],["YRA1202","SM SAINS KUCHING UTARA (SAKURA)"],["MRSM-KCH","MRSM KUCHING"]],"Padawan":[["YEA1301","SMK PENRISSEN NO. 1"],["YEA1302","SMK MATANG JAYA"]],"Sibu":[["YEB3101","SMK METHODIST SIBU"],["YEB3102","SMK SACRED HEART SIBU"],["YEB3103","SMK ST. ELIZABETH SIBU"],["YEB3104","SMJK TUNG HUA"],["YEA3101","SMK ROSLI DHOBY"]],"Miri":[["YEB4101","SMK ST. COLUMBA MIRI"],["YEB4102","SMK ST. JOSEPH MIRI"],["YEB4103","SMJK CHUNG HUA MIRI"],["YRA4101","SM SAINS MIRI (SAINSRI)"]],"Bintulu":[["YEA9101","SMK BINTULU"],["YEA9102","SMK BANDAR BINTULU"],["MRSM-BTU","MRSM BINTULU"]],"Samarahan":[["YEA8101","SMK KOTA SAMARAHAN"],["YEA8102","SMK MUARA TUANG"]],"Serian":[["YEA8201","SMK SERIAN"]],"Sri Aman":[["YEB2101","SMK ST. LUKE SRI AMAN"]],"Sarikei":[["YEB6101","SMK ST. ANTHONY SARIKEI"],["YEA6101","SMK TINGGI SARIKEI"]],"Kapit":[["YEA7101","SMK KAPIT"]],"Limbang":[["YEA5101","SMK LIMBANG"]],"Mukah":[["YEA3401","SMK THREE RIVERS"],["MRSM-MKH","MRSM MUKAH"]],"Betong":[["YEA2401","SMK ST. AUGUSTINE BETONG"],["MRSM-BTG2","MRSM BETONG"]],"Lawas":[["YEA5201","SMK LAWAS"]]},"WP Putrajaya":{"Putrajaya":[["WEA2001","SMK PUTRAJAYA PRESINT 8(1)"],["WEA2002","SMK PUTRAJAYA PRESINT 9(1)"],["WEA2003","SMK PUTRAJAYA PRESINT 9(2)"],["WEA2004","SMK PUTRAJAYA PRESINT 11(1)"],["WEA2005","SMK PUTRAJAYA PRESINT 14(1)"],["WEA2006","SMK PUTRAJAYA PRESINT 16(1)"],["WEA2007","SMK PUTRAJAYA PRESINT 18(1)"],["WRA2001","SEKOLAH SULTAN ALAM SHAH (SAS)"],["WFT2001","SMKA PUTRAJAYA"]]},"WP Labuan":{"Labuan":[["WEA1001","SMK LABUAN"],["WEB1002","SMK ST. ANTHONY LABUAN"],["WEB1003","SMK ST. ANNE LABUAN"],["WEA1004","SMK PANTAI"],["WRA1001","SM SAINS LABUAN"]]}};

let progressTablesReady = false;

export default {
  async fetch(request, env, execCtx) {
    const url = new URL(request.url);

    // ----- GET ROUTES: EDITORIAL PORTAL, OAUTH & APIs -----
    if (request.method === "GET") {
      try {
        if (url.pathname === "/" || url.pathname === "") {
          return htmlResponse(renderLandingHtml());
        }
        if (url.pathname === "/setup" || url.pathname === "/setup/") {
          return htmlResponse(renderSetupHtml());
        }
        if (url.pathname === "/review" || url.pathname === "/review/") {
          return htmlResponse(renderReviewAppHtml());
        }
        if (url.pathname === "/leaderboard" || url.pathname === "/leaderboard/") {
          return htmlResponse(renderLeaderboardHtml());
        }
        if (url.pathname === "/auth/google/start") {
          await ensureProgressTables(env);
          return await handleGoogleAuthStart(url, env);
        }
        if (url.pathname === "/auth/google/callback") {
          await ensureProgressTables(env);
          return await handleGoogleAuthCallback(url, env);
        }
        if (url.pathname === "/api/auth/status") {
          await ensureProgressTables(env);
          return await handleApiAuthStatus(url, env);
        }
        if (url.pathname === "/api/me") {
          await ensureProgressTables(env);
          return await handleApiMe(url, env);
        }
        if (url.pathname === "/api/schools") {
          await ensureProgressTables(env);
          return await handleApiSchools(url, env);
        }
        if (url.pathname === "/api/leaderboard") {
          await ensureProgressTables(env);
          return await handleApiLeaderboard(url, env);
        }
        if (url.pathname === "/api/review") {
          await ensureProgressTables(env);
          return await handleApiReviewList(url, env);
        }
        const paperMatch = url.pathname.match(/^\/api\/review\/paper\/(\d+)\/?$/);
        if (paperMatch) {
          await ensureProgressTables(env);
          return await handleApiReviewPaper(url, parseInt(paperMatch[1], 10), env);
        }
        const imgMatch = url.pathname.match(/^\/api\/img\/(\d+)\/(\d+)\/?$/);
        if (imgMatch) {
          return await handleApiQuestionImage(
            request,
            url,
            parseInt(imgMatch[1], 10),
            parseInt(imgMatch[2], 10),
            env,
            execCtx
          );
        }
        return new Response("Not Found", { status: 404 });
      } catch (err) {
        console.error("[GET] Route error:", err);
        return jsonResponse({ error: "Internal server error" }, 500);
      }
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    // ----- POST ROUTES: AUTH, PROFILE & ADMIN VISIBILITY APIs -----
    if (url.pathname === "/api/tma/verify") {
      try {
        await ensureProgressTables(env);
        return await handleApiTmaVerify(request, env);
      } catch (err) {
        console.error("[POST /api/tma/verify]", err);
        return jsonResponse({ error: "Verification failed" }, 500);
      }
    }
    if (url.pathname === "/api/auth/start-handoff") {
      try {
        await ensureProgressTables(env);
        return await handleApiAuthStartHandoff(request, url, env);
      } catch (err) {
        console.error("[POST /api/auth/start-handoff]", err);
        return jsonResponse({ error: "Could not start sign-in" }, 500);
      }
    }
    if (url.pathname === "/api/profile") {
      try {
        await ensureProgressTables(env);
        return await handleApiSaveProfile(request, url, env);
      } catch (err) {
        console.error("[POST /api/profile]", err);
        return jsonResponse({ error: "Could not save profile" }, 500);
      }
    }
    if (url.pathname === "/api/visibility") {
      try {
        await ensureProgressTables(env);
        return await handleApiToggleVisibility(request, env);
      } catch (err) {
        console.error("[POST /api/visibility]", err);
        return jsonResponse({ error: "Could not update visibility" }, 500);
      }
    }

    // ----- POST ROUTES: TELEGRAM WEBHOOKS -----
    if (env.TELEGRAM_WEBHOOK_SECRET) {
      const headerSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
      if (headerSecret !== env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
    }

    const match = url.pathname.match(/^\/bot\/([a-z0-9_-]+)\/?$/i);
    const botKey = match ? match[1].toLowerCase() : "master";
    const botCfg = BOT_CONFIGS[botKey];
    if (!botCfg) {
      return new Response("Unknown bot route", { status: 404 });
    }

    const token = env[botCfg.tokenSecret];
    if (!token) {
      console.error(`Missing secret ${botCfg.tokenSecret} for bot ${botKey}`);
      return new Response("Bot token not configured", { status: 500 });
    }

    const ctx = { env, bot: botCfg, token, origin: url.origin };

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    try {
      await ensureProgressTables(env);
      if (update.poll_answer) {
        await handlePollAnswer(update.poll_answer, ctx);
      } else if (update.callback_query) {
        await handleCallback(update.callback_query, ctx);
      } else if (update.message) {
        await handleMessage(update.message, ctx);
      }
    } catch (err) {
      console.error(`[${botKey}] Update error:`, err);
    }

    return new Response("OK", { status: 200 });
  },
};

// ---------- DATABASE INITIALIZATION ----------

async function ensureProgressTables(env) {
  if (progressTablesReady) return;
  await env.DB.batch([
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS users (
         user_id INTEGER PRIMARY KEY,
         first_name TEXT,
         username TEXT,
         email TEXT,
         google_sub TEXT,
         moe_name TEXT,
         avatar_url TEXT,
         state TEXT,
         daerah TEXT,
         school_code TEXT,
         school_name TEXT,
         profile_completed INTEGER NOT NULL DEFAULT 0,
         leaderboard_visible INTEGER NOT NULL DEFAULT 1,
         verified_at DATETIME,
         updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
       )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS auth_states (
         state TEXT PRIMARY KEY,
         user_id INTEGER NOT NULL,
         mode TEXT NOT NULL DEFAULT 'web',
         status TEXT NOT NULL DEFAULT 'pending',
         error_msg TEXT,
         created_at INTEGER NOT NULL
       )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS user_paper_scores (
         user_id INTEGER NOT NULL,
         paper_id INTEGER NOT NULL,
         best_score INTEGER NOT NULL DEFAULT 0,
         total_questions INTEGER NOT NULL DEFAULT 40,
         attempts INTEGER NOT NULL DEFAULT 1,
         last_score INTEGER NOT NULL DEFAULT 0,
         completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
         PRIMARY KEY (user_id, paper_id)
       )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS quiz_sessions (
         user_id INTEGER NOT NULL,
         paper_id INTEGER NOT NULL,
         chat_id INTEGER NOT NULL,
         score INTEGER NOT NULL DEFAULT 0,
         answered_count INTEGER NOT NULL DEFAULT 0,
         total_questions INTEGER NOT NULL DEFAULT 40,
         last_q_num INTEGER NOT NULL DEFAULT 1,
         started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
         updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
         PRIMARY KEY (user_id, paper_id)
       )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS active_polls (
         poll_id TEXT PRIMARY KEY,
         user_id INTEGER NOT NULL,
         chat_id INTEGER NOT NULL,
         paper_id INTEGER NOT NULL,
         q_num INTEGER NOT NULL,
         correct_option INTEGER NOT NULL,
         answered INTEGER NOT NULL DEFAULT 0,
         created_at DATETIME DEFAULT CURRENT_TIMESTAMP
       )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS user_answers (
         user_id INTEGER NOT NULL,
         paper_id INTEGER NOT NULL,
         q_num INTEGER NOT NULL,
         chosen_option INTEGER NOT NULL,
         correct_option INTEGER NOT NULL,
         is_correct INTEGER NOT NULL,
         answered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
         PRIMARY KEY (user_id, paper_id, q_num)
       )`
    ),
  ]);

  // Safe non-breaking column migrations for existing D1 databases
  const migrations = [
    "ALTER TABLE quiz_sessions ADD COLUMN last_q_num INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE quiz_sessions ADD COLUMN updated_at DATETIME",
    "ALTER TABLE users ADD COLUMN email TEXT",
    "ALTER TABLE users ADD COLUMN google_sub TEXT",
    "ALTER TABLE users ADD COLUMN moe_name TEXT",
    "ALTER TABLE users ADD COLUMN avatar_url TEXT",
    "ALTER TABLE users ADD COLUMN state TEXT",
    "ALTER TABLE users ADD COLUMN daerah TEXT",
    "ALTER TABLE users ADD COLUMN school_code TEXT",
    "ALTER TABLE users ADD COLUMN school_name TEXT",
    "ALTER TABLE users ADD COLUMN profile_completed INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN leaderboard_visible INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE users ADD COLUMN verified_at DATETIME",
  ];
  for (const sql of migrations) {
    try {
      await env.DB.prepare(sql).run();
    } catch {
      // Column already exists
    }
  }

  progressTablesReady = true;
}

async function upsertUser(env, from) {
  if (!from?.id) return;
  const name =
    [from.first_name, from.last_name].filter(Boolean).join(" ").trim() ||
    from.username ||
    "Student";
  await env.DB.prepare(
    `INSERT INTO users (user_id, first_name, username, updated_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       first_name = excluded.first_name,
       username = excluded.username,
       updated_at = CURRENT_TIMESTAMP`
  )
    .bind(from.id, name, from.username || null)
    .run();
}

async function getUserProfile(env, userId) {
  if (!userId) return null;
  return await env.DB.prepare(
    `SELECT user_id, first_name, username, email, google_sub, moe_name, avatar_url,
            state, daerah, school_code, school_name, profile_completed,
            COALESCE(leaderboard_visible, 1) AS leaderboard_visible, verified_at
     FROM users
     WHERE user_id = ?`
  )
    .bind(userId)
    .first();
}

function isInternalTester(userId) {
  return Number(userId) === INTERNAL_TEST_USER_ID;
}

function isSuperAdminMoe(userRow) {
  return Boolean(
    userRow &&
      userRow.email &&
      String(userRow.email).trim().toLowerCase() === SUPER_ADMIN_MOE_EMAIL
  );
}

function hasValidMoeEmail(userRow) {
  return Boolean(
    userRow &&
      userRow.email &&
      String(userRow.email).toLowerCase().endsWith(ALLOWED_MOE_DOMAIN)
  );
}

function isUserVerified(userRow) {
  return Boolean(
    hasValidMoeEmail(userRow) &&
      Number(userRow.profile_completed) === 1 &&
      userRow.state &&
      userRow.daerah &&
      userRow.school_name
  );
}

// Guest 1-set free trial tracker (for users who haven't signed in with @moe-dl.edu.my yet)
async function getGuestTrialStatus(env, userId) {
  const [scoresRes, sessionsRes, answersRes] = await Promise.all([
    env.DB.prepare("SELECT paper_id FROM user_paper_scores WHERE user_id = ?")
      .bind(userId)
      .all(),
    env.DB.prepare("SELECT paper_id FROM quiz_sessions WHERE user_id = ?")
      .bind(userId)
      .all(),
    env.DB.prepare("SELECT DISTINCT paper_id FROM user_answers WHERE user_id = ?")
      .bind(userId)
      .all(),
  ]);

  const completedIds = new Set((scoresRes.results || []).map((r) => Number(r.paper_id)));
  const startedIds = new Set([
    ...completedIds,
    ...(sessionsRes.results || []).map((r) => Number(r.paper_id)),
    ...(answersRes.results || []).map((r) => Number(r.paper_id)),
  ]);

  return {
    completedCount: completedIds.size,
    startedIds,
    trialExhausted: completedIds.size >= 1,
    canAccessPaper(paperId) {
      if (completedIds.size >= 1) return false;
      if (startedIds.size === 0) return true;
      return startedIds.has(Number(paperId));
    },
  };
}

function maskMoeName(rawName) {
  const clean = String(rawName || "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  if (!clean) return "MOE ****";
  const tokens = clean.split(" ").filter(Boolean);
  if (tokens.length === 1) {
    const t = tokens[0];
    return t.length <= 2 ? `${t[0] || "M"}****` : `${t.slice(0, 2)}****`;
  }
  if (tokens.length === 2) {
    return `${tokens[0]} ****`;
  }
  return `${tokens[0]} **** ${tokens[tokens.length - 1]}`;
}

function getInitials(rawName) {
  const clean = String(rawName || "").trim().toUpperCase();
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (!tokens.length) return "S";
  if (tokens.length === 1) return tokens[0].slice(0, 2);
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`;
}

function isAdmin(userId, env) {
  if (!env.ADMIN_USER_ID || !userId) return false;
  const admins = String(env.ADMIN_USER_ID)
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return admins.includes(String(userId));
}

// ---------- SIGNED AUTH LINKS, OAUTH & TELEGRAM MINI APP VERIFICATION ----------

function getSigningSecret(env) {
  return (
    env.REVIEW_SECRET ||
    env.TELEGRAM_WEBHOOK_SECRET ||
    env.TELEGRAM_BOT_TOKEN ||
    env.BIO_BOT_TOKEN ||
    "spm-booster-fallback"
  );
}

function getBaseUrl(env, fallbackOrigin = "https://zyuann.dpdns.org") {
  const configured = (env.REVIEW_BASE_URL || "").trim().replace(/\/+$/, "");
  return configured || fallbackOrigin;
}

function getReviewBaseUrl(ctx) {
  return getBaseUrl(ctx.env, ctx.origin);
}

async function hmacBytes(secret, message) {
  const enc = new TextEncoder();
  const keyBytes = typeof secret === "string" ? enc.encode(secret) : secret;
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return new Uint8Array(sig);
}

async function hmacHex(secret, message) {
  const bytes = await hmacBytes(secret, message);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomHex(byteLen = 24) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function signUserToken(userId, env) {
  const exp = Math.floor(Date.now() / 1000) + REVIEW_TOKEN_TTL_SEC;
  const sig = await hmacHex(getSigningSecret(env), `${userId}:${exp}`);
  return { u: String(userId), exp: String(exp), sig };
}

async function buildSetupUrl(userId, ctx) {
  const tok = await signUserToken(userId, ctx.env);
  const base = getReviewBaseUrl(ctx);
  const params = new URLSearchParams(tok);
  return `${base}/setup?${params.toString()}`;
}

async function buildReviewUrl(userId, ctx, paperId = null) {
  const tok = await signUserToken(userId, ctx.env);
  const base = getReviewBaseUrl(ctx);
  const params = new URLSearchParams(tok);
  if (paperId) params.set("paper", String(paperId));
  return `${base}/review?${params.toString()}`;
}

async function buildLeaderboardUrl(userId, ctx, subject = null, paperId = null, scope = null) {
  const base = getReviewBaseUrl(ctx);
  const params = new URLSearchParams();
  if (userId) {
    const tok = await signUserToken(userId, ctx.env);
    params.set("u", tok.u);
    params.set("exp", tok.exp);
    params.set("sig", tok.sig);
  }
  if (scope) params.set("scope", scope);
  if (subject) params.set("subject", subject);
  if (paperId) params.set("paper", String(paperId));
  const qs = params.toString();
  return qs ? `${base}/leaderboard?${qs}` : `${base}/leaderboard`;
}

async function verifyReviewAuth(url, env) {
  const u = url.searchParams.get("u");
  const expStr = url.searchParams.get("exp");
  const sig = url.searchParams.get("sig");
  return await verifyTokenValues(u, expStr, sig, env);
}

async function verifyTokenValues(u, expStr, sig, env) {
  if (!u || !expStr || !sig || !/^\d+$/.test(String(u)) || !/^\d+$/.test(String(expStr))) {
    return null;
  }
  const exp = parseInt(String(expStr), 10);
  if (exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  const expected = await hmacHex(getSigningSecret(env), `${u}:${exp}`);
  if (!constantTimeEqual(String(sig).toLowerCase(), expected.toLowerCase())) {
    return null;
  }
  return parseInt(String(u), 10);
}

async function verifyTelegramInitData(initData, env) {
  if (!initData || typeof initData !== "string") return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;

  const authDate = parseInt(params.get("auth_date") || "0", 10);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!authDate || Math.abs(nowSec - authDate) > 86400) {
    return null;
  }

  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k === "hash") continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const tokens = [
    env.TELEGRAM_BOT_TOKEN,
    env.BIO_BOT_TOKEN,
    env.PHY_BOT_TOKEN,
    env.SEJ_BOT_TOKEN,
  ].filter(Boolean);

  for (const botToken of tokens) {
    const secretKey = await hmacBytes("WebAppData", botToken);
    const expected = await hmacHex(secretKey, dataCheckString);
    if (constantTimeEqual(hash.toLowerCase(), expected.toLowerCase())) {
      const userJson = params.get("user");
      if (!userJson) return null;
      try {
        const user = JSON.parse(userJson);
        if (user && user.id) return user;
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function sendVerificationGate(chatId, userId, ctx, userRow = null, reason = "default") {
  const setupUrl = await buildSetupUrl(userId, ctx);
  const emailDone = hasValidMoeEmail(userRow);

  let intro = "Sign in with your Google MOE account (@moe-dl.edu.my) to continue.";
  if (reason === "trial_used") {
    intro = "You have used your 1 free trial set! Verify your @moe-dl.edu.my account to unlock unlimited Paper 1 sets, mistake review, and School/Daerah/State leaderboards.";
  } else if (reason === "feature_locked") {
    intro = "Mistake Review and Leaderboards require a verified @moe-dl.edu.my student profile.";
  }

  const lines = [
    "SPM Booster — MOE Account Verification",
    "",
    intro,
    "",
    "100% Free Forever — no payment or subscription required. New question sets are added and updated from time to time.",
    "",
    emailDone
      ? `1. Google MOE Account (@moe-dl.edu.my) — Verified (${userRow.email})`
      : "1. Sign in with Google using your @moe-dl.edu.my account (1 MOE account per Telegram account)",
    "2. Complete your student profile (State, Daerah & School)",
    "",
    "Choose how you want to verify below:",
  ];

  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: lines.join("\n"),
    reply_markup: {
      inline_keyboard: [
        [{ text: "Verify via Telegram Mini App", web_app: { url: setupUrl } }],
        [{ text: "Verify via Website (Browser)", url: setupUrl }],
      ],
    },
  });
}

// ---------- GOOGLE OAUTH 2.0, PROFILE & ADMIN VISIBILITY APIs ----------

async function handleApiTmaVerify(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const tgUser = await verifyTelegramInitData(body?.initData, env);
  if (!tgUser) {
    return jsonResponse({ error: "Invalid Telegram Mini App session" }, 401);
  }
  await upsertUser(env, tgUser);
  const tok = await signUserToken(tgUser.id, env);
  return jsonResponse({ ok: true, ...tok });
}

async function handleApiAuthStartHandoff(request, url, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const userId = await verifyTokenValues(body?.u, body?.exp, body?.sig, env);
  if (!userId) {
    return jsonResponse({ error: "Invalid or expired session link" }, 401);
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return jsonResponse({ error: "Google OAuth is not configured on the server yet." }, 500);
  }

  const state = randomHex(20);
  const nowSec = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO auth_states (state, user_id, mode, status, error_msg, created_at)
     VALUES (?, ?, 'tma', 'pending', NULL, ?)`
  )
    .bind(state, userId, nowSec)
    .run();

  const base = getBaseUrl(env, url.origin);
  return jsonResponse({
    ok: true,
    state,
    auth_url: `${base}/auth/google/start?state=${encodeURIComponent(state)}`,
  });
}

async function handleGoogleAuthStart(url, env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return htmlResponse(
      renderOAuthStatusHtml(
        "Google OAuth Not Configured",
        "The administrator needs to set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Cloudflare Workers.",
        false
      ),
      500
    );
  }

  let state = url.searchParams.get("state");
  if (state) {
    const rec = await env.DB.prepare(
      "SELECT state, user_id, created_at FROM auth_states WHERE state = ? AND status = 'pending'"
    )
      .bind(state)
      .first();
    if (!rec || Math.floor(Date.now() / 1000) - Number(rec.created_at) > AUTH_STATE_TTL_SEC) {
      return htmlResponse(
        renderOAuthStatusHtml(
          "Sign-In Session Expired",
          "Please return to Telegram and tap the verification button again.",
          false
        ),
        400
      );
    }
  } else {
    const userId = await verifyReviewAuth(url, env);
    if (!userId) {
      return htmlResponse(
        renderOAuthStatusHtml(
          "Invalid Verification Link",
          "Open your verification link from @spmboosterbot in Telegram first.",
          false
        ),
        401
      );
    }
    state = randomHex(20);
    const nowSec = Math.floor(Date.now() / 1000);
    await env.DB.prepare(
      `INSERT INTO auth_states (state, user_id, mode, status, error_msg, created_at)
       VALUES (?, ?, 'web', 'pending', NULL, ?)`
    )
      .bind(state, userId, nowSec)
      .run();
  }

  const base = getBaseUrl(env, url.origin);
  const redirectUri = `${base}/auth/google/callback`;
  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleAuthUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  googleAuthUrl.searchParams.set("redirect_uri", redirectUri);
  googleAuthUrl.searchParams.set("response_type", "code");
  googleAuthUrl.searchParams.set("scope", "openid email profile");
  googleAuthUrl.searchParams.set("hd", "moe-dl.edu.my");
  googleAuthUrl.searchParams.set("prompt", "select_account");
  googleAuthUrl.searchParams.set("state", state);

  return Response.redirect(googleAuthUrl.toString(), 302);
}

async function handleGoogleAuthCallback(url, env) {
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const oauthErr = url.searchParams.get("error");

  if (!state) {
    return htmlResponse(
      renderOAuthStatusHtml("Missing State", "Invalid OAuth callback request.", false),
      400
    );
  }

  const rec = await env.DB.prepare(
    "SELECT state, user_id, mode, status, created_at FROM auth_states WHERE state = ?"
  )
    .bind(state)
    .first();

  if (!rec || Math.floor(Date.now() / 1000) - Number(rec.created_at) > AUTH_STATE_TTL_SEC) {
    return htmlResponse(
      renderOAuthStatusHtml(
        "Session Expired",
        "Your sign-in link expired. Please return to Telegram and try again.",
        false
      ),
      400
    );
  }

  const userId = Number(rec.user_id);
  const base = getBaseUrl(env, url.origin);
  const tok = await signUserToken(userId, env);
  const setupUrl = `${base}/setup?${new URLSearchParams(tok).toString()}`;

  const failAuth = async (title, msg) => {
    await env.DB.prepare(
      "UPDATE auth_states SET status = 'error', error_msg = ? WHERE state = ?"
    )
      .bind(msg, state)
      .run();
    return htmlResponse(renderOAuthStatusHtml(title, msg, false, setupUrl), 400);
  };

  if (oauthErr || !code) {
    return await failAuth(
      "Sign-In Cancelled",
      "Google sign-in was cancelled or denied. Please try again with your @moe-dl.edu.my account."
    );
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${base}/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    console.error("Google token exchange failed:", await tokenRes.text());
    return await failAuth(
      "Verification Failed",
      "Could not verify your Google sign-in token. Please try again."
    );
  }

  const tokenData = await tokenRes.json();
  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userInfoRes.ok) {
    return await failAuth(
      "Profile Fetch Failed",
      "Could not retrieve your Google account profile. Please try again."
    );
  }

  const info = await userInfoRes.json();
  const email = String(info.email || "").trim().toLowerCase();
  const emailVerified = Boolean(info.email_verified);
  const googleSub = String(info.sub || "").trim();
  const moeName = String(info.name || info.given_name || "MOE STUDENT")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  const avatarUrl = String(info.picture || "").trim() || null;

  if (!emailVerified || !email.endsWith(ALLOWED_MOE_DOMAIN)) {
    return await failAuth(
      "MOE Account Required",
      `Access is restricted to official @moe-dl.edu.my Google accounts. You signed in with "${email || "unknown"}". Please choose your @moe-dl.edu.my account.`
    );
  }

  if (!googleSub) {
    return await failAuth("Invalid Account", "Missing Google account identifier.");
  }

  // Strict 1-to-1 binding (both directions):
  // 1) This MOE account cannot already be linked to a different Telegram ID
  const existingLink = await env.DB.prepare(
    `SELECT user_id FROM users
     WHERE (google_sub = ? OR LOWER(email) = LOWER(?)) AND user_id != ?`
  )
    .bind(googleSub, email, userId)
    .first();

  if (existingLink) {
    return await failAuth(
      "MOE Account Already Linked",
      `The MOE account ${email} is already linked to another Telegram account. Each @moe-dl.edu.my account can only be linked to one Telegram ID.`
    );
  }

  // 2) This Telegram ID cannot swap to a different MOE account once already linked
  const currentSelf = await getUserProfile(env, userId);
  if (currentSelf?.google_sub && currentSelf.google_sub !== googleSub) {
    return await failAuth(
      "Telegram Account Already Linked",
      `Your Telegram account is already permanently linked to ${currentSelf.email}. One Telegram account can only be linked to one @moe-dl.edu.my account.`
    );
  }

  await env.DB.prepare(
    `INSERT INTO users (user_id, email, google_sub, moe_name, avatar_url, verified_at, updated_at)
     VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       email = excluded.email,
       google_sub = excluded.google_sub,
       moe_name = excluded.moe_name,
       avatar_url = excluded.avatar_url,
       verified_at = CURRENT_TIMESTAMP,
       updated_at = CURRENT_TIMESTAMP`
  )
    .bind(userId, email, googleSub, moeName, avatarUrl)
    .run();

  await env.DB.prepare(
    "UPDATE auth_states SET status = 'done', error_msg = NULL WHERE state = ?"
  )
    .bind(state)
    .run();

  if (rec.mode === "tma") {
    return htmlResponse(
      renderOAuthStatusHtml(
        "MOE Account Verified",
        `Signed in as ${moeName} (${email}). Return to Telegram to finish your profile setup, or continue right here in your browser.`,
        true,
        setupUrl
      )
    );
  }

  return Response.redirect(setupUrl, 302);
}

async function handleApiAuthStatus(url, env) {
  const state = url.searchParams.get("state");
  if (!state) return jsonResponse({ error: "Missing state" }, 400);
  const rec = await env.DB.prepare(
    "SELECT status, error_msg FROM auth_states WHERE state = ?"
  )
    .bind(state)
    .first();
  if (!rec) return jsonResponse({ status: "expired" });
  return jsonResponse({ status: rec.status, error: rec.error_msg || null });
}

async function handleApiMe(url, env) {
  const userId = await verifyReviewAuth(url, env);
  if (!userId) {
    return jsonResponse({ authenticated: false, error: "Open via your Telegram bot verification link." }, 401);
  }
  const user = await getUserProfile(env, userId);
  const states = Object.keys(MALAYSIA_SCHOOLS).sort();
  if (isInternalTester(userId)) {
    states.unshift(INTERNAL_TEST_SCHOOL.state);
  }
  return jsonResponse({
    authenticated: true,
    user: {
      user_id: userId,
      telegram_name: user?.first_name || "Student",
      username: user?.username || null,
      email: user?.email || null,
      email_verified: hasValidMoeEmail(user),
      moe_name: user?.moe_name || null,
      masked_name: user?.moe_name ? maskMoeName(user.moe_name) : null,
      avatar_url: user?.avatar_url || null,
      state: user?.state || null,
      daerah: user?.daerah || null,
      school_code: user?.school_code || null,
      school_name: user?.school_name || null,
      profile_completed: isUserVerified(user),
      is_internal_tester: isInternalTester(userId),
      is_super_admin_moe: isSuperAdminMoe(user),
      leaderboard_visible: user ? Number(user.leaderboard_visible ?? 1) === 1 : true,
    },
    states,
  });
}

async function handleApiToggleVisibility(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const userId = await verifyTokenValues(body?.u, body?.exp, body?.sig, env);
  if (!userId) {
    return jsonResponse({ error: "Invalid or expired session" }, 401);
  }
  const user = await getUserProfile(env, userId);
  if (!isSuperAdminMoe(user)) {
    return jsonResponse({ error: "Only the administrator account can toggle leaderboard visibility." }, 403);
  }
  const visible = body?.visible ? 1 : 0;
  await env.DB.prepare(
    "UPDATE users SET leaderboard_visible = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?"
  )
    .bind(visible, userId)
    .run();
  return jsonResponse({ ok: true, leaderboard_visible: visible === 1 });
}

async function handleApiSchools(url, env) {
  const userId = await verifyReviewAuth(url, env);
  const allowInternal = isInternalTester(userId);
  const stateParam = (url.searchParams.get("state") || "").trim();
  const daerahParam = (url.searchParams.get("daerah") || "").trim();
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  // Special internal testing state/school — strictly hidden from everyone except 8847390292
  if (stateParam === INTERNAL_TEST_SCHOOL.state) {
    if (!allowInternal) {
      return jsonResponse({ states: Object.keys(MALAYSIA_SCHOOLS).sort(), daerahs: [], schools: [] });
    }
    return jsonResponse({
      states: [INTERNAL_TEST_SCHOOL.state, ...Object.keys(MALAYSIA_SCHOOLS).sort()],
      daerahs: [INTERNAL_TEST_SCHOOL.daerah],
      schools: [INTERNAL_TEST_SCHOOL],
    });
  }

  const states = Object.keys(MALAYSIA_SCHOOLS).sort();
  if (allowInternal) {
    states.unshift(INTERNAL_TEST_SCHOOL.state);
  }

  const daerahs =
    stateParam && MALAYSIA_SCHOOLS[stateParam]
      ? Object.keys(MALAYSIA_SCHOOLS[stateParam]).sort()
      : [];

  let schools = [];
  if (allowInternal && !stateParam && (!q || INTERNAL_TEST_SCHOOL.name.toLowerCase().includes(q) || "internal".includes(q) || "test".includes(q))) {
    schools.push(INTERNAL_TEST_SCHOOL);
  }

  const targetStates = stateParam && MALAYSIA_SCHOOLS[stateParam]
    ? [stateParam]
    : Object.keys(MALAYSIA_SCHOOLS);

  for (const st of targetStates) {
    const dMap = MALAYSIA_SCHOOLS[st];
    const targetDaerahs = daerahParam && dMap[daerahParam] ? [daerahParam] : Object.keys(dMap);
    for (const d of targetDaerahs) {
      for (const [code, name] of dMap[d]) {
        if (!q || name.toLowerCase().includes(q) || code.toLowerCase().includes(q) || d.toLowerCase().includes(q)) {
          schools.push({ code, name, state: st, daerah: d });
        }
      }
    }
  }

  schools.sort((a, b) => {
    if (a.code === INTERNAL_TEST_SCHOOL.code) return -1;
    if (b.code === INTERNAL_TEST_SCHOOL.code) return 1;
    return a.name.localeCompare(b.name);
  });

  return jsonResponse({
    states,
    daerahs,
    schools: schools.slice(0, 60),
    total_matches: schools.length,
  });
}

async function handleApiSaveProfile(request, url, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  const userId = await verifyTokenValues(body?.u, body?.exp, body?.sig, env);
  if (!userId) {
    return jsonResponse({ error: "Invalid or expired session. Open setup from Telegram again." }, 401);
  }

  const user = await getUserProfile(env, userId);
  if (!hasValidMoeEmail(user)) {
    return jsonResponse({ error: "Please sign in with your @moe-dl.edu.my Google account first." }, 403);
  }

  let state = String(body?.state || "").trim();
  let daerah = String(body?.daerah || "").trim();
  let schoolCode = String(body?.school_code || "").trim().toUpperCase();
  let schoolName = String(body?.school_name || "").trim().replace(/\s+/g, " ").toUpperCase();

  if (!state || !daerah || !schoolName) {
    return jsonResponse({ error: "State, Daerah, and School are all required." }, 400);
  }

  // Strict server-side enforcement for [INTERNAL TESTING SCHOOL]
  const wantsInternal =
    schoolCode === INTERNAL_TEST_SCHOOL.code ||
    state === INTERNAL_TEST_SCHOOL.state ||
    daerah === INTERNAL_TEST_SCHOOL.daerah ||
    schoolName.includes("INTERNAL TESTING");

  if (wantsInternal) {
    if (!isInternalTester(userId)) {
      return jsonResponse({ error: "You are not authorized to select the internal testing school." }, 403);
    }
    state = INTERNAL_TEST_SCHOOL.state;
    daerah = INTERNAL_TEST_SCHOOL.daerah;
    schoolCode = INTERNAL_TEST_SCHOOL.code;
    schoolName = INTERNAL_TEST_SCHOOL.name;
  } else {
    if (!MALAYSIA_SCHOOLS[state] || !MALAYSIA_SCHOOLS[state][daerah]) {
      return jsonResponse({ error: "Please choose a valid State and Daerah from the list." }, 400);
    }
    if (schoolName.length < 3 || schoolName.length > 100) {
      return jsonResponse({ error: "Please enter or select a valid school name." }, 400);
    }
    const found = MALAYSIA_SCHOOLS[state][daerah].find(
      ([c, n]) => c === schoolCode || n.toUpperCase() === schoolName
    );
    if (found) {
      schoolCode = found[0];
      schoolName = found[1];
    } else {
      schoolCode = `CUSTOM-${schoolName.replace(/[^A-Z0-9]/g, "").slice(0, 16) || "SCH"}`;
    }
  }

  await env.DB.prepare(
    `UPDATE users
     SET state = ?, daerah = ?, school_code = ?, school_name = ?,
         profile_completed = 1, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`
  )
    .bind(state, daerah, schoolCode, schoolName, userId)
    .run();

  if (env.TELEGRAM_BOT_TOKEN) {
    try {
      const base = getBaseUrl(env, url.origin);
      const tok = await signUserToken(userId, env);
      const lbUrl = `${base}/leaderboard?${new URLSearchParams(tok).toString()}`;
      await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: userId,
          text: `Profile verified.\n\nName: ${user.moe_name}\nSchool: ${schoolName}\nDaerah: ${daerah}, ${state}\n\nYou now have unlimited access to all SPM Booster subject bots — free forever, with new question sets updated from time to time.`,
          reply_markup: {
            inline_keyboard: [
              ...MASTER_SUBJECT_LINKS.map((s) => [{ text: `${s.label} Quiz Bot`, url: s.url }]),
              [{ text: "Open Leaderboard", url: lbUrl }],
            ],
          },
        }),
      });
    } catch {
      // Ignore if user hasn't started @spmboosterbot yet
    }
  }

  return jsonResponse({
    ok: true,
    profile: {
      state,
      daerah,
      school_code: schoolCode,
      school_name: schoolName,
      masked_name: maskMoeName(user.moe_name),
      profile_completed: true,
    },
  });
}

function renderOAuthStatusHtml(title, message, ok, continueUrl = null) {
  const esc = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const badgeColor = ok ? "#1B6B4A" : "#A62639";
  const badgeBg = ok ? "#EAF4EF" : "#FBECEF";
  const badgeText = ok ? "Verified" : "Action Required";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} — SPM Booster</title>
<style>
  body { margin:0; background:#F7F7F5; color:#141413; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
  .card { width:100%; max-width:440px; background:#FFFFFF; border:1px solid #E5E5E0; border-radius:10px; padding:28px; }
  .badge { display:inline-block; font-size:12px; font-weight:600; color:${badgeColor}; background:${badgeBg}; padding:4px 10px; border-radius:999px; margin-bottom:14px; }
  h1 { margin:0 0 10px; font-family:Georgia,"Times New Roman",serif; font-size:22px; font-weight:600; letter-spacing:-0.01em; }
  p { margin:0 0 20px; font-size:14px; line-height:1.6; color:#4A4945; }
  .btn { display:inline-block; text-decoration:none; background:#1D3557; color:#FFFFFF; font-size:14px; font-weight:500; padding:10px 16px; border-radius:7px; }
  .btn:hover { background:#152843; }
</style>
</head>
<body>
  <div class="card">
    <div class="badge">${badgeText}</div>
    <h1>${esc(title)}</h1>
    <p>${esc(message)}</p>
    ${continueUrl ? `<a class="btn" href="${esc(continueUrl)}">Continue to Profile Setup</a>` : ""}
  </div>
</body>
</html>`;
}

// ---------- TELEGRAM API HELPERS ----------

async function tg(ctx, method, payload) {
  const res = await fetch(
    `https://api.telegram.org/bot${ctx.token}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  const data = await res.json();
  if (!data.ok) {
    console.error(`[${ctx.bot.key}] Telegram ${method} error:`, JSON.stringify(data));
  }
  return data;
}

async function tgMultipart(ctx, method, formData) {
  const res = await fetch(
    `https://api.telegram.org/bot${ctx.token}/${method}`,
    {
      method: "POST",
      body: formData,
    }
  );
  const data = await res.json();
  if (!data.ok) {
    console.error(`[${ctx.bot.key}] Telegram ${method} multipart error:`, JSON.stringify(data));
  }
  return data;
}

function chunkButtons(buttons, cols = 2) {
  const rows = [];
  for (let i = 0; i < buttons.length; i += cols) {
    rows.push(buttons.slice(i, i + cols));
  }
  return rows;
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}

// ---------- POLL ANSWER HANDLER (AUTO-ADVANCE + SAVE EVERY ANSWER + COMPLETION CARD) ----------

async function handlePollAnswer(pollAnswer, ctx) {
  const { env } = ctx;
  const pollId = pollAnswer.poll_id;
  const user = pollAnswer.user;
  const userId = user?.id;
  if (!pollId || !userId) return;

  const poll = await env.DB.prepare(
    `SELECT poll_id, user_id, chat_id, paper_id, q_num, correct_option, answered
     FROM active_polls
     WHERE poll_id = ?`
  )
    .bind(pollId)
    .first();

  if (!poll || poll.answered) return;

  // Atomic lock so double-taps cannot double-fire
  const lockRes = await env.DB.prepare(
    "UPDATE active_polls SET answered = 1 WHERE poll_id = ? AND answered = 0"
  )
    .bind(pollId)
    .run();
  if (!lockRes?.meta?.changes) return;

  await upsertUser(env, user);
  const pollUserRow = await getUserProfile(env, userId);
  if (!isUserVerified(pollUserRow)) {
    const trial = await getGuestTrialStatus(env, userId);
    if (!trial.canAccessPaper(poll.paper_id)) {
      await sendVerificationGate(poll.chat_id, userId, ctx, pollUserRow, "trial_used");
      return;
    }
  }

  const chosen = Array.isArray(pollAnswer.option_ids) ? pollAnswer.option_ids[0] : -1;
  const isCorrect = chosen === poll.correct_option ? 1 : 0;

  // Check if there is a next question
  const nextRow = await env.DB.prepare(
    "SELECT MIN(q_num) AS next_q FROM questions WHERE paper_id = ? AND q_num > ?"
  )
    .bind(poll.paper_id, poll.q_num)
    .first();

  const nextQNum = nextRow?.next_q || poll.q_num + 1;

  // Save this exact answer for the Review Web App + update active session progress atomically
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO user_answers (user_id, paper_id, q_num, chosen_option, correct_option, is_correct, answered_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id, paper_id, q_num) DO UPDATE SET
         chosen_option = excluded.chosen_option,
         correct_option = excluded.correct_option,
         is_correct = excluded.is_correct,
         answered_at = CURRENT_TIMESTAMP`
    ).bind(userId, poll.paper_id, poll.q_num, chosen, poll.correct_option, isCorrect),
    env.DB.prepare(
      `INSERT INTO quiz_sessions (user_id, paper_id, chat_id, score, answered_count, total_questions, last_q_num, started_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 40, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id, paper_id) DO UPDATE SET
         score = quiz_sessions.score + ?,
         answered_count = quiz_sessions.answered_count + 1,
         last_q_num = ?,
         chat_id = excluded.chat_id,
         updated_at = CURRENT_TIMESTAMP`
    ).bind(userId, poll.paper_id, poll.chat_id, isCorrect, nextQNum, isCorrect, nextQNum),
  ]);

  if (nextRow?.next_q) {
    const admin = isAdmin(userId, env);
    await sendQuestion(poll.chat_id, userId, poll.paper_id, nextRow.next_q, admin, ctx);
    return;
  }

  // Last question answered -> save highest score & send Completion Card IMAGE!
  await finishPaperAndSendCard(poll.chat_id, user, poll.paper_id, ctx);
}

// ---------- PAUSE / END QUIZ HANDLER (SAVES PROGRESS FOR RESUME) ----------

async function handleEndQuiz(chatId, userId, paperId, ctx) {
  const { env, bot } = ctx;

  let session = null;
  if (paperId) {
    session = await env.DB.prepare(
      `SELECT qs.paper_id, qs.score, qs.answered_count, qs.last_q_num,
              p.subject, p.year, p.state,
              (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS total
       FROM quiz_sessions qs
       JOIN papers p ON p.id = qs.paper_id
       WHERE qs.user_id = ? AND qs.paper_id = ?`
    )
      .bind(userId, paperId)
      .first();
  } else {
    // /end typed without a specific paperId -> find most recent active session in this subject
    session = await env.DB.prepare(
      `SELECT qs.paper_id, qs.score, qs.answered_count, qs.last_q_num,
              p.subject, p.year, p.state,
              (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS total
       FROM quiz_sessions qs
       JOIN papers p ON p.id = qs.paper_id
       WHERE qs.user_id = ? AND (? IS NULL OR p.subject = ?)
       ORDER BY qs.updated_at DESC, qs.started_at DESC
       LIMIT 1`
    )
      .bind(userId, bot.subject, bot.subject)
      .first();
  }

  if (!session) {
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: "You don't have an active quiz running right now. Tap /start to pick a paper!",
    });
    return;
  }

  // Clear pending active_polls so tapping old polls won't auto-send new questions
  await env.DB.prepare(
    "DELETE FROM active_polls WHERE user_id = ? AND paper_id = ?"
  )
    .bind(userId, session.paper_id)
    .run();

  // If they didn't answer any questions yet, remove the empty session cleanly
  if (!session.answered_count) {
    await env.DB.prepare(
      "DELETE FROM quiz_sessions WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, session.paper_id)
      .run();

    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `Quiz ended (${session.subject} ${session.year} — ${session.state}). No questions were answered yet.`,
      reply_markup: {
        inline_keyboard: [
          [{ text: `All ${session.year} States`, callback_data: `yr:${session.year}` }],
          [{ text: "All Years", callback_data: "years" }],
        ],
      },
    });
    return;
  }

  const total = session.total || 40;
  const resumeQ = Math.min(total, Math.max(1, session.last_q_num || session.answered_count + 1));
  const reviewUrl = await buildReviewUrl(userId, ctx, session.paper_id);

  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: [
      `⏸ Quiz Paused & Progress Saved!`,
      `${session.subject} ${session.year} — ${session.state}`,
      `Answered: ${session.answered_count}/${total} • Current Score: ${session.score}/${session.answered_count}`,
      `\nCome back anytime to resume from Q${resumeQ}, or review your answers on the web:`,
    ].join("\n"),
    reply_markup: {
      inline_keyboard: [
        [{ text: `▶️ Resume from Q${resumeQ}`, callback_data: `resume:${session.paper_id}` }],
        [{ text: "🔍 Review Answers on Web", url: reviewUrl }],
        [
          { text: "🔄 Restart Q1", callback_data: `q:${session.paper_id}:1` },
          { text: `All ${session.year} States`, callback_data: `yr:${session.year}` },
        ],
      ],
    },
  });
}

async function finishPaperAndSendCard(chatId, user, paperId, ctx) {
  const { env } = ctx;
  const userId = user.id;

  const paper = await env.DB.prepare(
    `SELECT p.id, p.subject, p.year, p.state, COUNT(q.id) AS total
     FROM papers p
     LEFT JOIN questions q ON q.paper_id = p.id
     WHERE p.id = ?
     GROUP BY p.id`
  )
    .bind(paperId)
    .first();

  if (!paper) return;

  const session = await env.DB.prepare(
    "SELECT score, answered_count FROM quiz_sessions WHERE user_id = ? AND paper_id = ?"
  )
    .bind(userId, paperId)
    .first();

  const prevRecord = await env.DB.prepare(
    "SELECT best_score, attempts FROM user_paper_scores WHERE user_id = ? AND paper_id = ?"
  )
    .bind(userId, paperId)
    .first();

  const total = paper.total || 40;
  const finalScore = Math.min(total, session?.score ?? 0);
  const wrongCount = Math.max(0, total - finalScore);
  const prevBest = prevRecord ? prevRecord.best_score : null;
  const bestScore = prevBest === null ? finalScore : Math.max(prevBest, finalScore);
  const isNewBest = prevBest === null || finalScore > prevBest;

  // Always keep HIGHEST marks in database
  await env.DB.prepare(
    `INSERT INTO user_paper_scores (user_id, paper_id, best_score, total_questions, attempts, last_score, completed_at)
     VALUES (?, ?, ?, ?, 1, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id, paper_id) DO UPDATE SET
       best_score = MAX(user_paper_scores.best_score, excluded.best_score),
       total_questions = excluded.total_questions,
       attempts = user_paper_scores.attempts + 1,
       last_score = excluded.last_score,
       completed_at = CURRENT_TIMESTAMP`
  )
    .bind(userId, paperId, finalScore, total, finalScore)
    .run();

  // Clean up finished session & old polls (keep user_answers permanently for Review Web App!)
  await env.DB.batch([
    env.DB.prepare("DELETE FROM quiz_sessions WHERE user_id = ? AND paper_id = ?").bind(userId, paperId),
    env.DB.prepare("DELETE FROM active_polls WHERE user_id = ? AND paper_id = ?").bind(userId, paperId),
  ]);

  const cardUserRow = await getUserProfile(env, userId);
  const studentName =
    cardUserRow?.moe_name ||
    [user.first_name, user.last_name].filter(Boolean).join(" ").trim() ||
    user.username ||
    "SPM STUDENT";

  const pct = total > 0 ? Math.round((finalScore / total) * 100) : 0;
  const { grade } = getSpmGrade(pct);
  const reviewUrl = await buildReviewUrl(userId, ctx, paper.id);

  const captionLines = [
    `🎉 ${paper.subject} ${paper.year} — ${paper.state} Completed!`,
    `Score: ${finalScore}/${total} (${pct}%) • Grade ${grade}`,
    isNewBest && prevBest !== null
      ? `🏆 New Personal Best! (Previous: ${prevBest}/${total})`
      : `✅ Best Score Saved: ${bestScore}/${total}`,
  ];

  const reviewBtnLabel =
    wrongCount > 0
      ? `🔍 Review ${wrongCount} Wrong Answer${wrongCount === 1 ? "" : "s"}`
      : "🔍 Review All Answers";

  const replyMarkup = {
    inline_keyboard: [
      [{ text: reviewBtnLabel, url: reviewUrl }],
      [
        { text: "🏆 Leaderboard", callback_data: `lb:p:${paper.id}` },
        { text: "🔄 Try Again", callback_data: `paper:${paper.id}` },
      ],
      [
        { text: `All ${paper.year} States`, callback_data: `yr:${paper.year}` },
        { text: "All Years", callback_data: "years" },
      ],
    ],
  };

  try {
    const pngBytes = await buildCompletionCardPng({
      subject: paper.subject,
      year: paper.year,
      state: paper.state,
      score: finalScore,
      total,
      bestScore,
      isNewBest,
      studentName,
    });

    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append(
      "photo",
      new Blob([pngBytes], { type: "image/png" }),
      `${paper.subject}_${paper.year}_${paper.state}_card.png`
    );
    form.append("caption", captionLines.join("\n"));
    form.append("reply_markup", JSON.stringify(replyMarkup));

    const res = await tgMultipart(ctx, "sendPhoto", form);
    if (res.ok) {
      if (!isUserVerified(cardUserRow)) {
        await sendVerificationGate(chatId, userId, ctx, cardUserRow, "trial_used");
      }
      return;
    }
  } catch (err) {
    console.error("Completion card generation failed:", err);
  }

  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: captionLines.join("\n"),
    reply_markup: replyMarkup,
  });
  if (!isUserVerified(cardUserRow)) {
    await sendVerificationGate(chatId, userId, ctx, cardUserRow, "trial_used");
  }
}

// ---------- MESSAGE HANDLER ----------

async function handleMessage(msg, ctx) {
  const { env, bot } = ctx;
  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const text = (msg.text || "").trim();

  if (msg.from) {
    await upsertUser(env, msg.from);
  }

  if (text === "/myid") {
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `Your Telegram User ID is: ${userId}`,
    });
    return;
  }

  const userProfile = await getUserProfile(env, userId);
  const verified = isUserVerified(userProfile);

  if (text === "/profile" || text.startsWith("/profile@")) {
    if (!verified) {
      await sendVerificationGate(chatId, userId, ctx, userProfile, "default");
      return;
    }
    const setupUrl = await buildSetupUrl(userId, ctx);
    const visLine = isSuperAdminMoe(userProfile)
      ? `\nLeaderboard Visibility (Admin): ${Number(userProfile.leaderboard_visible ?? 1) === 1 ? "ON (Visible)" : "OFF (Hidden)"}`
      : "";
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `Verified Student Profile\n\nName: ${userProfile.moe_name}\nMasked Leaderboard Name: ${maskMoeName(userProfile.moe_name)}\nEmail: ${userProfile.email}\nSchool: ${userProfile.school_name}\nDaerah: ${userProfile.daerah}, ${userProfile.state}${visLine}`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: "Edit Profile (Mini App)", web_app: { url: setupUrl } },
            { text: "Website", url: setupUrl },
          ],
        ],
      },
    });
    return;
  }

  // Admin-only visibility toggle command for m-10303917@moe-dl.edu.my
  if (text === "/visibility" || text.startsWith("/visibility@")) {
    if (!isSuperAdminMoe(userProfile)) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "This command is restricted to the administrator account.",
      });
      return;
    }
    const nextVis = Number(userProfile.leaderboard_visible ?? 1) === 1 ? 0 : 1;
    await env.DB.prepare(
      "UPDATE users SET leaderboard_visible = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?"
    )
      .bind(nextVis, userId)
      .run();
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: nextVis === 1
        ? "Admin Leaderboard Visibility is now ON (your account is visible on leaderboards)."
        : "Admin Leaderboard Visibility is now OFF (your account is hidden from all leaderboards).",
    });
    return;
  }

  // /leaderboard requires verified MOE profile
  if (text === "/leaderboard" || text.startsWith("/leaderboard@") || text === "/top" || text.startsWith("/top@")) {
    if (!verified) {
      await sendVerificationGate(chatId, userId, ctx, userProfile, "feature_locked");
      return;
    }
    await sendTelegramLeaderboard(chatId, null, userId, bot.subject || "all", null, ctx, "school");
    return;
  }

  // /review requires verified MOE profile
  if (text === "/review" || text.startsWith("/review@")) {
    if (!verified) {
      await sendVerificationGate(chatId, userId, ctx, userProfile, "feature_locked");
      return;
    }
    const reviewUrl = await buildReviewUrl(userId, ctx);
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: "Open your SPM Booster Mistake Review dashboard below to filter wrong answers and inspect diagrams:",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "Open Review (Mini App)", web_app: { url: reviewUrl } },
            { text: "Website", url: reviewUrl },
          ],
        ],
      },
    });
    return;
  }

  // Guest 1-set free trial gate: once 1 set is finished, lock all further bot access until MOE verification
  if (!verified) {
    const trial = await getGuestTrialStatus(env, userId);
    if (trial.trialExhausted) {
      await sendVerificationGate(chatId, userId, ctx, userProfile, "trial_used");
      return;
    }
  }

  // MASTER HUB BOT (@spmboosterbot)
  if (!bot.subject) {
    await sendMasterHub(chatId, userId, ctx);
    return;
  }

  // SUBJECT BOT (@bio_spmboosterbot, @phy_spmboosterbot, @sej_spmboosterbot)
  if (text === "/end" || text.startsWith("/end@")) {
    await handleEndQuiz(chatId, userId, null, ctx);
    return;
  }

  if (text.startsWith("/start") || text === "/quiz") {
    await sendYearMenu(chatId, null, userId, ctx);
    return;
  }

  // ----- ADMIN QC PANEL -----
  if (text === "/qc" || text.startsWith("/qc ")) {
    if (!isAdmin(userId, env)) {
      await tg(ctx, "sendMessage", { chat_id: chatId, text: "Admin only." });
      return;
    }
    const arg = text.split(/\s+/)[1];
    if (arg && /^\d+$/.test(arg)) {
      await runPaperQC(chatId, null, parseInt(arg, 10), ctx);
    } else {
      await sendQCMenu(chatId, null, ctx);
    }
    return;
  }

  // ----- ADMIN COMMANDS (inside Subject Bot) -----
  if (text.startsWith("/add")) {
    if (!isAdmin(userId, env)) {
      await tg(ctx, "sendMessage", { chat_id: chatId, text: "Admin only." });
      return;
    }
    const parts = text.split(/\s+/).slice(1);
    if (parts.length >= 3 && !/^\d{4}$/.test(parts[0]) && /^\d{4}$/.test(parts[1])) {
      parts.shift();
    }

    if (parts.length < 2 || !/^\d{4}$/.test(parts[0])) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `Usage in ${bot.subject} bot:\n/add <Year> <State or Model Set>\nExamples:\n/add 2026 Perak\n/add 2026 Model Set 1`,
      });
      return;
    }

    const year = parseInt(parts[0], 10);
    const state = parts.slice(1).join(" ");

    await env.DB.prepare(
      `INSERT INTO admin_uploads (user_id, subject, year, state, question_pdf_file_id, updated_at)
       VALUES (?, ?, ?, ?, NULL, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
         subject = excluded.subject,
         year = excluded.year,
         state = excluded.state,
         question_pdf_file_id = NULL,
         updated_at = CURRENT_TIMESTAMP`
    )
      .bind(userId, bot.subject, year, state)
      .run();

    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `Ready to add: ${bot.subject} ${year} (${state}).\n\nStep 1/2: Upload the Question Paper PDF now (under 20 MB).`,
    });
    return;
  }

  if (text === "/cancel" && isAdmin(userId, env)) {
    await env.DB.prepare("DELETE FROM admin_uploads WHERE user_id = ?")
      .bind(userId)
      .run();
    await tg(ctx, "sendMessage", { chat_id: chatId, text: "Upload cancelled." });
    return;
  }

  if (text === "/drafts" && isAdmin(userId, env)) {
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.subject, p.year, p.state, COUNT(q.id) AS q_count
       FROM papers p
       LEFT JOIN questions q ON q.paper_id = p.id
       WHERE p.status = 'draft' AND p.subject = ?
       GROUP BY p.id
       ORDER BY p.id DESC`
    )
      .bind(bot.subject)
      .all();

    if (!results.length) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `No draft ${bot.subject} papers.`,
      });
      return;
    }

    const lines = results.map(
      (r) => `#${r.id} — ${r.subject} ${r.year} ${r.state} (${r.q_count} Qs)`
    );
    const buttons = results.map((r) => [
      { text: `QC #${r.id}`, callback_data: `qcp:${r.id}` },
      { text: `Publish #${r.id}`, callback_data: `pub:${r.id}` },
      { text: `Delete #${r.id}`, callback_data: `del:${r.id}` },
    ]);

    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `${bot.subject} Draft Papers:\n${lines.join("\n")}`,
      reply_markup: { inline_keyboard: buttons },
    });
    return;
  }

  if (text.startsWith("/publish ") && isAdmin(userId, env)) {
    const paperId = parseInt(text.split(/\s+/)[1], 10);
    await setPaperStatus(chatId, paperId, "published", ctx);
    return;
  }

  if (text.startsWith("/unpublish ") && isAdmin(userId, env)) {
    const paperId = parseInt(text.split(/\s+/)[1], 10);
    await setPaperStatus(chatId, paperId, "draft", ctx);
    return;
  }

  if (text.startsWith("/delete ") && isAdmin(userId, env)) {
    const paperId = parseInt(text.split(/\s+/)[1], 10);
    await deletePaper(chatId, paperId, ctx);
    return;
  }

  // ----- ADMIN PDF UPLOAD FLOW -----
  if (msg.document && isAdmin(userId, env)) {
    const session = await env.DB.prepare(
      "SELECT * FROM admin_uploads WHERE user_id = ? AND subject = ?"
    )
      .bind(userId, bot.subject)
      .first();

    if (!session) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `Start with /add <Year> <State or Model Set> inside this ${bot.subject} bot first.`,
      });
      return;
    }

    const fileName = (msg.document.file_name || "").toLowerCase();
    const fileSize = msg.document.file_size || 0;
    if (!fileName.endsWith(".pdf")) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "Please upload a PDF file.",
      });
      return;
    }
    if (fileSize > 20 * 1024 * 1024) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "This PDF is over Telegram's 20 MB bot limit. Please compress it under 20 MB and send again.",
      });
      return;
    }

    if (!session.question_pdf_file_id) {
      await env.DB.prepare(
        "UPDATE admin_uploads SET question_pdf_file_id = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?"
      )
        .bind(msg.document.file_id, userId)
        .run();

      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "Got the Question Paper PDF!\n\nStep 2/2: Now upload the Skema (Answer Key) PDF.",
      });
      return;
    }

    const skemaFileId = msg.document.file_id;
    await env.DB.prepare("DELETE FROM admin_uploads WHERE user_id = ?")
      .bind(userId)
      .run();

    const ok = await triggerGitHubWorkflow(env, {
      bot_key: bot.key,
      subject: session.subject,
      year: session.year,
      state: session.state,
      question_file_id: session.question_pdf_file_id,
      skema_file_id: skemaFileId,
      admin_chat_id: chatId,
    });

    if (ok) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `Processing ${session.subject} ${session.year} (${session.state}) in GitHub Actions...\nI will message you here once it's ready as a draft.`,
      });
    } else {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "Failed to trigger GitHub Actions. Check GITHUB_REPO and GITHUB_TOKEN secrets.",
      });
    }
  }
}

async function triggerGitHubWorkflow(env, payload) {
  const res = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "spm-quiz-bot",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event_type: "process_paper",
        client_payload: payload,
      }),
    }
  );
  if (!res.ok) {
    console.error("GitHub dispatch failed:", res.status, await res.text());
    return false;
  }
  return true;
}

// ---------- CALLBACK HANDLER ----------

async function handleCallback(cb, ctx) {
  const { env } = ctx;
  const chatId = cb.message.chat.id;
  const msgId = cb.message.message_id;
  const userId = cb.from.id;
  const data = cb.data || "";
  const admin = isAdmin(userId, env);
  const isPhotoMsg = Boolean(cb.message.photo);

  await tg(ctx, "answerCallbackQuery", { callback_query_id: cb.id });
  await upsertUser(env, cb.from);

  const cbUserProfile = await getUserProfile(env, userId);
  const cbVerified = isUserVerified(cbUserProfile);

  if (!cbVerified) {
    if (data.startsWith("lb:") || data.startsWith("lbs:")) {
      await sendVerificationGate(chatId, userId, ctx, cbUserProfile, "feature_locked");
      return;
    }
    const trial = await getGuestTrialStatus(env, userId);
    if (trial.trialExhausted) {
      await sendVerificationGate(chatId, userId, ctx, cbUserProfile, "trial_used");
      return;
    }
    if (data.startsWith("q:") || data.startsWith("resume:") || data.startsWith("endq:")) {
      const pid = parseInt(data.split(":")[1], 10);
      if (pid && !trial.canAccessPaper(pid)) {
        await sendVerificationGate(chatId, userId, ctx, cbUserProfile, "trial_used");
        return;
      }
    }
  }

  const editableMsgId = isPhotoMsg ? null : msgId;

  if (data === "years") {
    await sendYearMenu(chatId, editableMsgId, userId, ctx);
    return;
  }

  if (data.startsWith("lbs:")) {
    const parts = data.split(":");
    const scope = parts[1] || "school";
    if (parts[2] === "p" && parts[3]) {
      await sendTelegramLeaderboard(chatId, editableMsgId, userId, null, parseInt(parts[3], 10), ctx, scope);
    } else {
      const subj = parts[2] || "all";
      await sendTelegramLeaderboard(chatId, editableMsgId, userId, subj, null, ctx, scope);
    }
    return;
  }

  if (data.startsWith("lb:")) {
    const parts = data.split(":");
    if (parts[1] === "p" && parts[2]) {
      await sendTelegramLeaderboard(chatId, editableMsgId, userId, null, parseInt(parts[2], 10), ctx, "school");
    } else {
      const subj = parts[1] || "all";
      await sendTelegramLeaderboard(chatId, editableMsgId, userId, subj, null, ctx, "school");
    }
    return;
  }

  if (data.startsWith("yr:")) {
    const year = parseInt(data.slice(3), 10);
    await sendStateMenu(chatId, editableMsgId, year, userId, ctx);
    return;
  }

  if (data.startsWith("paper:")) {
    const paperId = parseInt(data.slice(6), 10);
    await sendPaperIntro(chatId, editableMsgId, paperId, userId, ctx);
    return;
  }

  if (data.startsWith("endq:")) {
    const paperId = parseInt(data.slice(5), 10);
    await handleEndQuiz(chatId, userId, paperId, ctx);
    return;
  }

  if (data.startsWith("resume:")) {
    const paperId = parseInt(data.slice(7), 10);
    const session = await env.DB.prepare(
      "SELECT last_q_num FROM quiz_sessions WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, paperId)
      .first();

    const qNum = session?.last_q_num || 1;
    // Clear any stale active polls before resuming
    await env.DB.prepare(
      "DELETE FROM active_polls WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, paperId)
      .run();

    await sendQuestion(chatId, userId, paperId, qNum, admin, ctx);
    return;
  }

  if (data.startsWith("q:")) {
    const [, paperIdStr, qNumStr] = data.split(":");
    const paperId = parseInt(paperIdStr, 10);
    const qNum = parseInt(qNumStr, 10);

    // Starting/restarting from intro resets the active quiz session for a clean score count
    await env.DB.batch([
      env.DB.prepare(
        "DELETE FROM active_polls WHERE user_id = ? AND paper_id = ?"
      ).bind(userId, paperId),
      env.DB.prepare(
        `INSERT INTO quiz_sessions (user_id, paper_id, chat_id, score, answered_count, total_questions, last_q_num, started_at, updated_at)
         VALUES (?, ?, ?, 0, 0, 40, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT(user_id, paper_id) DO UPDATE SET
           score = 0,
           answered_count = 0,
           last_q_num = excluded.last_q_num,
           chat_id = excluded.chat_id,
           started_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP`
      ).bind(userId, paperId, chatId, qNum),
    ]);

    await sendQuestion(chatId, userId, paperId, qNum, admin, ctx);
    return;
  }

  // ----- ADMIN QC CALLBACKS -----
  if (!admin) return;

  if (data === "qcmenu") {
    await sendQCMenu(chatId, editableMsgId, ctx);
    return;
  }

  if (data.startsWith("qcp:")) {
    const paperId = parseInt(data.slice(4), 10);
    await runPaperQC(chatId, editableMsgId, paperId, ctx);
    return;
  }

  if (data.startsWith("fixans:")) {
    const [, paperIdStr, qNumStr, optStr] = data.split(":");
    const paperId = parseInt(paperIdStr, 10);
    const qNum = parseInt(qNumStr, 10);
    const optIdx = parseInt(optStr, 10);
    await env.DB.prepare(
      "UPDATE questions SET correct_option = ? WHERE paper_id = ? AND q_num = ?"
    )
      .bind(optIdx, paperId, qNum)
      .run();
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `Updated Paper #${paperId} Q${qNum} answer -> ${OPTION_LETTERS[optIdx]}.`,
    });
    return;
  }

  if (data.startsWith("pub:")) {
    await setPaperStatus(chatId, parseInt(data.slice(4), 10), "published", ctx);
    return;
  }

  if (data.startsWith("unpub:")) {
    await setPaperStatus(chatId, parseInt(data.slice(6), 10), "draft", ctx);
    return;
  }

  if (data.startsWith("del:")) {
    await deletePaper(chatId, parseInt(data.slice(4), 10), ctx);
    return;
  }
}

// ---------- ADMIN QC PANEL ----------

async function sendQCMenu(chatId, editMsgId, ctx) {
  const { env, bot } = ctx;
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.year, p.state, p.status, COUNT(q.id) AS q_count
     FROM papers p
     LEFT JOIN questions q ON q.paper_id = p.id
     WHERE p.subject = ?
     GROUP BY p.id
     ORDER BY p.year DESC, p.state ASC`
  )
    .bind(bot.subject)
    .all();

  if (!results.length) {
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `No ${bot.subject} papers in database yet.`,
    });
    return;
  }

  const buttons = chunkButtons(
    results.map((r) => {
      const icon = r.status === "published" ? "🟢" : "🟡";
      const warn = r.q_count < 40 ? " ⚠️" : "";
      return {
        text: `${icon} ${r.year} ${r.state} (${r.q_count})${warn}`,
        callback_data: `qcp:${r.id}`,
      };
    }),
    2
  );

  const payload = {
    chat_id: chatId,
    text: `🛠 ${bot.subject} Admin QC Panel\n\nTap any paper to verify images, preview questions, fix answer keys, or publish/hide:`,
    reply_markup: { inline_keyboard: buttons },
  };
  if (editMsgId) {
    payload.message_id = editMsgId;
    await tg(ctx, "editMessageText", payload);
  } else {
    await tg(ctx, "sendMessage", payload);
  }
}

async function runPaperQC(chatId, editMsgId, paperId, ctx) {
  const { env } = ctx;
  const paper = await env.DB.prepare(
    "SELECT id, subject, year, state, status FROM papers WHERE id = ?"
  )
    .bind(paperId)
    .first();

  if (!paper) {
    await tg(ctx, "sendMessage", { chat_id: chatId, text: `Paper #${paperId} not found.` });
    return;
  }

  const { results: qs } = await env.DB.prepare(
    "SELECT q_num, file_id, correct_option FROM questions WHERE paper_id = ? ORDER BY q_num ASC"
  )
    .bind(paperId)
    .all();

  const sample = qs.length > 1 ? [qs[0], qs[qs.length - 1]] : qs;
  const checks = await Promise.all(
    sample.map(async (q) => {
      const res = await tg(ctx, "getFile", { file_id: q.file_id });
      return { q_num: q.q_num, broken: !res.ok && res.error_code === 400 };
    })
  );

  const broken = checks.filter((c) => c.broken).map((c) => `Q${c.q_num}`);
  const statusIcon = paper.status === "published" ? "🟢 PUBLISHED" : "🟡 DRAFT";
  const healthLine =
    qs.length === 40 && broken.length === 0
      ? "✅ Image Health: 40/40 valid on this bot"
      : broken.length > 0
      ? `❌ Wrong-Bot/Broken Images: ${broken.join(", ")}\nFix: re-run bulk_import.py with --force`
      : `⚠️ Question Count: ${qs.length}/40`;

  const actionRow =
    paper.status === "published"
      ? [
          { text: "Hide (Move to Draft)", callback_data: `unpub:${paper.id}` },
          { text: "Delete Paper", callback_data: `del:${paper.id}` },
        ]
      : [
          { text: "Publish Live", callback_data: `pub:${paper.id}` },
          { text: "Delete Paper", callback_data: `del:${paper.id}` },
        ];

  const payload = {
    chat_id: chatId,
    text: `🛠 QC Report — #${paper.id} ${paper.subject} ${paper.year} (${paper.state})\nStatus: ${statusIcon}\nQuestions: ${qs.length}\n${healthLine}`,
    reply_markup: {
      inline_keyboard: [
        [
          { text: "Preview Q1", callback_data: `q:${paper.id}:1` },
          { text: "Q11", callback_data: `q:${paper.id}:11` },
          { text: "Q21", callback_data: `q:${paper.id}:21` },
          { text: "Q31", callback_data: `q:${paper.id}:31` },
        ],
        actionRow,
        [{ text: "« Back to QC Panel", callback_data: "qcmenu" }],
      ],
    },
  };

  if (editMsgId) {
    payload.message_id = editMsgId;
    await tg(ctx, "editMessageText", payload);
  } else {
    await tg(ctx, "sendMessage", payload);
  }
}

// ---------- MENUS & QUIZ DELIVERY ----------

async function sendMasterHub(chatId, userId, ctx) {
  const [userProfile, reviewUrl, lbUrl, setupUrl] = await Promise.all([
    getUserProfile(ctx.env, userId),
    buildReviewUrl(userId, ctx),
    buildLeaderboardUrl(userId, ctx, "all", null, "school"),
    buildSetupUrl(userId, ctx),
  ]);
  const verified = isUserVerified(userProfile);

  const buttons = MASTER_SUBJECT_LINKS.map((s) => [
    { text: `${s.label} Quiz Bot`, url: s.url },
  ]);

  if (verified) {
    buttons.push([
      { text: "Leaderboard (Mini App)", web_app: { url: lbUrl } },
      { text: "Leaderboard (Web)", url: lbUrl },
    ]);
    buttons.push([
      { text: "Mistake Review", url: reviewUrl },
      { text: "My Profile", web_app: { url: setupUrl } },
    ]);
  } else {
    buttons.push([
      { text: "Verify MOE Account (Mini App)", web_app: { url: setupUrl } },
      { text: "Website", url: setupUrl },
    ]);
  }

  const text = verified
    ? "Welcome to SPM Booster.\n\n100% Free Forever — new question sets are updated from time to time.\nChoose a subject bot below to start practising Paper 1 Trial & Model Set quizzes:"
    : "Welcome to SPM Booster.\n\n100% Free Forever (no payment required) — new question sets are updated from time to time.\n\nYou can try 1 full Paper 1 set right away in any subject bot below. After your first set, verify your @moe-dl.edu.my account to unlock unlimited sets, Mistake Review, and School/Daerah/State leaderboards.";

  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: buttons },
  });
}

async function sendYearMenu(chatId, editMsgId, userId, ctx) {
  const { env, bot } = ctx;
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT year FROM papers WHERE status = 'published' AND subject = ? ORDER BY year DESC"
  )
    .bind(bot.subject)
    .all();

  const text = results.length
    ? `${bot.subject} Paper 1 — Choose Year:`
    : `No published ${bot.subject} quizzes yet. Check back soon!`;

  const buttons = chunkButtons(
    results.map((r) => ({
      text: String(r.year),
      callback_data: `yr:${r.year}`,
    })),
    3
  );
  const reviewUrl = await buildReviewUrl(userId, ctx);
  buttons.push([
    { text: "🏆 Leaderboard", callback_data: `lb:${bot.subject}` },
    { text: "🔍 Review (Web)", url: reviewUrl },
  ]);
  buttons.push([
    { text: "Switch Subject (@spmboosterbot)", url: "https://t.me/spmboosterbot?start=hub" },
  ]);

  const method = editMsgId ? "editMessageText" : "sendMessage";
  const payload = {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: buttons },
  };
  if (editMsgId) payload.message_id = editMsgId;
  await tg(ctx, method, payload);
}

async function sendStateMenu(chatId, editMsgId, year, userId, ctx) {
  const { env, bot } = ctx;
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.state,
            s.best_score, s.total_questions,
            qs.answered_count AS paused_answered
     FROM papers p
     LEFT JOIN user_paper_scores s
       ON s.paper_id = p.id AND s.user_id = ?
     LEFT JOIN quiz_sessions qs
       ON qs.paper_id = p.id AND qs.user_id = ?
     WHERE p.status = 'published' AND p.subject = ? AND p.year = ?
     ORDER BY p.state ASC`
  )
    .bind(userId, userId, bot.subject, year)
    .all();

  const buttons = chunkButtons(
    results.map((r) => {
      const done = r.best_score !== null && r.best_score !== undefined;
      const paused = (r.paused_answered || 0) > 0;
      const total = r.total_questions || 40;
      let label = r.state;
      if (done && paused) {
        label = `${r.state} ✅ (${r.best_score}/${total}) ⏸`;
      } else if (done) {
        label = `${r.state} ✅ (${r.best_score}/${total})`;
      } else if (paused) {
        label = `${r.state} ⏸ (${r.paused_answered}/${total})`;
      }
      return {
        text: label,
        callback_data: `paper:${r.id}`,
      };
    }),
    2
  );
  buttons.push([{ text: "Back to Years", callback_data: "years" }]);

  const method = editMsgId ? "editMessageText" : "sendMessage";
  const payload = {
    chat_id: chatId,
    text: `${bot.subject} ${year} — Choose State / Set:`,
    reply_markup: { inline_keyboard: buttons },
  };
  if (editMsgId) payload.message_id = editMsgId;
  await tg(ctx, method, payload);
}

async function sendPaperIntro(chatId, editMsgId, paperId, userId, ctx) {
  const { env } = ctx;
  const paper = await env.DB.prepare(
    `SELECT p.id, p.subject, p.year, p.state, COUNT(q.id) AS total, MIN(q.q_num) AS first_q
     FROM papers p
     LEFT JOIN questions q ON q.paper_id = p.id
     WHERE p.id = ?
     GROUP BY p.id`
  )
    .bind(paperId)
    .first();

  if (!paper || !paper.total) {
    const method = editMsgId ? "editMessageText" : "sendMessage";
    const payload = {
      chat_id: chatId,
      text: "This paper has no questions yet.",
      reply_markup: {
        inline_keyboard: [[{ text: "Back to Years", callback_data: "years" }]],
      },
    };
    if (editMsgId) payload.message_id = editMsgId;
    await tg(ctx, method, payload);
    return;
  }

  const [scoreRec, pausedSession, ansStats] = await Promise.all([
    env.DB.prepare(
      "SELECT best_score, total_questions, attempts FROM user_paper_scores WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, paperId)
      .first(),
    env.DB.prepare(
      "SELECT score, answered_count, last_q_num FROM quiz_sessions WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, paperId)
      .first(),
    env.DB.prepare(
      "SELECT COUNT(*) AS cnt, SUM(CASE WHEN is_correct = 0 THEN 1 ELSE 0 END) AS wrong_cnt FROM user_answers WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, paperId)
      .first(),
  ]);

  const statusLines = [];
  if (scoreRec) {
    statusLines.push(`Best Score: ${scoreRec.best_score}/${scoreRec.total_questions || paper.total} ✅`);
  }
  const hasPaused = pausedSession && pausedSession.answered_count > 0 && pausedSession.last_q_num <= paper.total;
  if (hasPaused) {
    statusLines.push(
      `⏸ Saved Progress: ${pausedSession.answered_count}/${paper.total} answered (Score: ${pausedSession.score}/${pausedSession.answered_count})`
    );
  }

  const inlineKeyboard = [];
  if (hasPaused) {
    inlineKeyboard.push([
      { text: `▶️ Resume Question ${pausedSession.last_q_num}`, callback_data: `resume:${paper.id}` },
    ]);
    inlineKeyboard.push([
      { text: `🔄 Restart from Question ${paper.first_q}`, callback_data: `q:${paper.id}:${paper.first_q}` },
    ]);
  } else {
    inlineKeyboard.push([
      { text: `Start Question ${paper.first_q}`, callback_data: `q:${paper.id}:${paper.first_q}` },
    ]);
  }

  if (ansStats && ansStats.cnt > 0) {
    const reviewUrl = await buildReviewUrl(userId, ctx, paper.id);
    const wrongCount = ansStats.wrong_cnt || 0;
    const revLabel =
      wrongCount > 0
        ? `🔍 Review ${wrongCount} Wrong Answer${wrongCount === 1 ? "" : "s"}`
        : "🔍 Review My Answers";
    inlineKeyboard.push([{ text: revLabel, url: reviewUrl }]);
  }

  const jumpRow = [];
  for (let start = 1; start <= paper.total; start += 10) {
    jumpRow.push({ text: `Q${start}`, callback_data: `q:${paper.id}:${start}` });
  }
  inlineKeyboard.push(jumpRow);
  inlineKeyboard.push([{ text: "Back to States / Sets", callback_data: `yr:${paper.year}` }]);

  const extraText = statusLines.length ? `\n${statusLines.join("\n")}` : "";
  const method = editMsgId ? "editMessageText" : "sendMessage";
  const payload = {
    chat_id: chatId,
    text: `${paper.subject} • ${paper.year} • ${paper.state}\nTotal Questions: ${paper.total}${extraText}\n\nTap an answer on each poll to auto-advance, or tap ⏸ Save & End Quiz (or type /end) anytime to pause:`,
    reply_markup: { inline_keyboard: inlineKeyboard },
  };
  if (editMsgId) payload.message_id = editMsgId;
  await tg(ctx, method, payload);
}

async function sendQuestion(chatId, userId, paperId, qNum, adminView, ctx) {
  const { env } = ctx;
  const q = await env.DB.prepare(
    `SELECT q.q_num, q.file_id, q.correct_option, q.explanation, p.state
     FROM questions q
     JOIN papers p ON p.id = q.paper_id
     WHERE q.paper_id = ? AND q.q_num = ?`
  )
    .bind(paperId, qNum)
    .first();

  if (!q) {
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: "End of paper! Great job.",
      reply_markup: {
        inline_keyboard: [[{ text: "Choose Another Paper", callback_data: "years" }]],
      },
    });
    return;
  }

  const imageCaption = q.state
    ? `${q.q_num} (${q.state.toUpperCase()})`
    : String(q.q_num);

  const photoRes = await tg(ctx, "sendPhoto", {
    chat_id: chatId,
    photo: q.file_id,
    caption: imageCaption,
  });

  if (!photoRes.ok) {
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `⚠️ Q${q.q_num} image failed to load (wrong bot file_id or deleted).${adminView ? "\nAdmin: run bulk_import.py with --force to re-upload this paper." : ""}`,
    });
  }

  const keyboard = [];
  if (adminView) {
    keyboard.push(
      OPTION_LETTERS.map((letter, idx) => ({
        text: idx === q.correct_option ? `✓ ${letter}` : `Set ${letter}`,
        callback_data: `fixans:${paperId}:${q.q_num}:${idx}`,
      }))
    );
    keyboard.push([
      { text: "⏸ Save & End Quiz", callback_data: `endq:${paperId}` },
      { text: `🛠 QC Paper #${paperId}`, callback_data: `qcp:${paperId}` },
    ]);
  } else {
    keyboard.push([{ text: "⏸ Save & End Quiz", callback_data: `endq:${paperId}` }]);
  }

  const pollPayload = {
    chat_id: chatId,
    question: String(q.q_num),
    options: OPTION_LETTERS,
    is_anonymous: false,
    type: "quiz",
    correct_option_id: q.correct_option,
    reply_markup: { inline_keyboard: keyboard },
  };

  if (q.explanation) {
    pollPayload.explanation = q.explanation.slice(0, 200);
  }

  const pollRes = await tg(ctx, "sendPoll", pollPayload);
  const pollId = pollRes?.result?.poll?.id;
  if (pollId && userId) {
    await env.DB.prepare(
      `INSERT OR REPLACE INTO active_polls (poll_id, user_id, chat_id, paper_id, q_num, correct_option, answered)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    )
      .bind(pollId, userId, chatId, paperId, q.q_num, q.correct_option)
      .run();
  }
}

// ---------- ADMIN HELPERS ----------

async function setPaperStatus(chatId, paperId, status, ctx) {
  await ctx.env.DB.prepare("UPDATE papers SET status = ? WHERE id = ?")
    .bind(status, paperId)
    .run();
  const label = status === "published" ? "PUBLISHED and live" : "HIDDEN (moved to draft)";
  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: `Paper #${paperId} is now ${label} on @${ctx.bot.username}.`,
  });
}

async function deletePaper(chatId, paperId, ctx) {
  await ctx.env.DB.batch([
    ctx.env.DB.prepare("DELETE FROM questions WHERE paper_id = ?").bind(paperId),
    ctx.env.DB.prepare("DELETE FROM user_paper_scores WHERE paper_id = ?").bind(paperId),
    ctx.env.DB.prepare("DELETE FROM quiz_sessions WHERE paper_id = ?").bind(paperId),
    ctx.env.DB.prepare("DELETE FROM active_polls WHERE paper_id = ?").bind(paperId),
    ctx.env.DB.prepare("DELETE FROM user_answers WHERE paper_id = ?").bind(paperId),
    ctx.env.DB.prepare("DELETE FROM papers WHERE id = ?").bind(paperId),
  ]);
  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: `Paper #${paperId} deleted.`,
  });
}

// ---------- REVIEW WEBSITE API ENDPOINTS ----------

async function handleApiReviewList(url, env) {
  const userId = await verifyReviewAuth(url, env);
  if (!userId) {
    return jsonResponse({ error: "Invalid or expired review link. Type /review in Telegram for a fresh link." }, 401);
  }

  const [userRow, papersRes] = await Promise.all([
    env.DB.prepare("SELECT first_name, username, moe_name, email, profile_completed, state, daerah, school_name FROM users WHERE user_id = ?")
      .bind(userId)
      .first(),
    env.DB.prepare(
      `SELECT p.id, p.subject, p.year, p.state,
              (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS total_questions,
              COUNT(ua.q_num) AS answered_count,
              SUM(CASE WHEN ua.is_correct = 1 THEN 1 ELSE 0 END) AS correct_count,
              SUM(CASE WHEN ua.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count,
              MAX(ua.answered_at) AS last_answered_at,
              ups.best_score,
              ups.attempts,
              qs.answered_count AS paused_count,
              qs.last_q_num
       FROM user_answers ua
       JOIN papers p ON p.id = ua.paper_id
       LEFT JOIN user_paper_scores ups ON ups.paper_id = p.id AND ups.user_id = ua.user_id
       LEFT JOIN quiz_sessions qs ON qs.paper_id = p.id AND qs.user_id = ua.user_id
       WHERE ua.user_id = ?
       GROUP BY p.id
       ORDER BY last_answered_at DESC`
    )
      .bind(userId)
      .all(),
  ]);

  if (!isUserVerified(userRow)) {
    return jsonResponse({ error: "Please complete Google MOE (@moe-dl.edu.my) verification and profile setup first." }, 403);
  }

  return jsonResponse({
    user: {
      name: userRow?.moe_name || userRow?.first_name || userRow?.username || "SPM Student",
      username: userRow?.username || null,
    },
    papers: (papersRes.results || []).map((r) => ({
      id: r.id,
      subject: r.subject,
      year: r.year,
      state: r.state,
      total_questions: r.total_questions || 40,
      answered_count: r.answered_count || 0,
      correct_count: r.correct_count || 0,
      wrong_count: r.wrong_count || 0,
      best_score: r.best_score ?? null,
      attempts: r.attempts || 0,
      in_progress: (r.paused_count || 0) > 0,
      last_q_num: r.last_q_num || null,
      last_answered_at: r.last_answered_at,
    })),
  });
}

async function handleApiReviewPaper(url, paperId, env) {
  const userId = await verifyReviewAuth(url, env);
  if (!userId) {
    return jsonResponse({ error: "Invalid or expired review link. Type /review in Telegram for a fresh link." }, 401);
  }

  const [paper, scoreRec, qsRes, ansRes] = await Promise.all([
    env.DB.prepare("SELECT id, subject, year, state FROM papers WHERE id = ?")
      .bind(paperId)
      .first(),
    env.DB.prepare(
      "SELECT best_score, total_questions, attempts FROM user_paper_scores WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, paperId)
      .first(),
    env.DB.prepare(
      "SELECT q_num, correct_option, explanation FROM questions WHERE paper_id = ? ORDER BY q_num ASC"
    )
      .bind(paperId)
      .all(),
    env.DB.prepare(
      "SELECT q_num, chosen_option, correct_option, is_correct, answered_at FROM user_answers WHERE user_id = ? AND paper_id = ?"
    )
      .bind(userId, paperId)
      .all(),
  ]);

  if (!paper) {
    return jsonResponse({ error: "Paper not found" }, 404);
  }

  const ansMap = new Map();
  for (const a of ansRes.results || []) {
    ansMap.set(a.q_num, a);
  }

  const completedPaper = Boolean(scoreRec);
  const questions = (qsRes.results || []).map((q) => {
    const a = ansMap.get(q.q_num);
    if (a) {
      return {
        q_num: q.q_num,
        answered: true,
        chosen_option: a.chosen_option,
        correct_option: q.correct_option,
        is_correct: a.chosen_option === q.correct_option,
        explanation: q.explanation || "",
        answered_at: a.answered_at,
      };
    }
    return {
      q_num: q.q_num,
      answered: false,
      chosen_option: null,
      // Only reveal answer keys of unanswered questions if the student has completed the paper before
      correct_option: completedPaper ? q.correct_option : null,
      is_correct: null,
      explanation: completedPaper ? q.explanation || "" : "",
      answered_at: null,
    };
  });

  const answeredList = questions.filter((q) => q.answered);
  const correctCount = answeredList.filter((q) => q.is_correct).length;
  const wrongCount = answeredList.length - correctCount;

  return jsonResponse({
    paper: {
      id: paper.id,
      subject: paper.subject,
      year: paper.year,
      state: paper.state,
      total_questions: questions.length,
      best_score: scoreRec?.best_score ?? null,
      attempts: scoreRec?.attempts || 0,
      answered_count: answeredList.length,
      correct_count: correctCount,
      wrong_count: wrongCount,
    },
    questions,
  });
}

async function handleApiQuestionImage(request, url, paperId, qNum, env, execCtx) {
  const userId = await verifyReviewAuth(url, env);
  if (!userId) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Check Cloudflare Edge Cache first (0 Telegram API calls on repeat views!)
  const cache = caches.default;
  const cacheKey = new Request(`${url.origin}/__img_cache/${paperId}/${qNum}`, {
    method: "GET",
  });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const row = await env.DB.prepare(
    `SELECT q.file_id, p.subject
     FROM questions q
     JOIN papers p ON p.id = q.paper_id
     WHERE q.paper_id = ? AND q.q_num = ?`
  )
    .bind(paperId, qNum)
    .first();

  if (!row || !row.file_id) {
    return new Response("Image not found", { status: 404 });
  }

  const botKey = SUBJECT_TO_BOT_KEY[row.subject] || "master";
  const token = env[BOT_CONFIGS[botKey].tokenSecret];
  if (!token) {
    return new Response("Bot token missing", { status: 500 });
  }

  const getFileRes = await fetch(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(row.file_id)}`
  );
  const fileInfo = await getFileRes.json();
  if (!fileInfo.ok || !fileInfo.result?.file_path) {
    return new Response("Telegram file unavailable", { status: 502 });
  }

  const imgRes = await fetch(
    `https://api.telegram.org/file/bot${token}/${fileInfo.result.file_path}`
  );
  if (!imgRes.ok) {
    return new Response("Failed to fetch image", { status: 502 });
  }

  const contentType = imgRes.headers.get("Content-Type") || "image/jpeg";
  const response = new Response(imgRes.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=604800, immutable",
    },
  });

  if (execCtx && typeof execCtx.waitUntil === "function") {
    execCtx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

// ---------- ZERO-COST PURE-JS COMPLETION CARD PNG GENERATOR ----------

const FONT_5X7 = {
  " ": [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  0: [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  1: [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  2: [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  3: [0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e],
  4: [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  5: [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  6: [0x0e, 0x10, 0x1e, 0x11, 0x11, 0x11, 0x0e],
  7: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  8: [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  9: [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  "+": [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  "-": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  "/": [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  ":": [0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x00],
  ".": [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "@": [0x0e, 0x11, 0x17, 0x15, 0x17, 0x10, 0x0e],
  "|": [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  _: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f],
  "#": [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
};

function getSpmGrade(pct) {
  if (pct >= 90) return { grade: "A+", accent: [16, 185, 129], label: "CEMERLANG TERTINGGI" };
  if (pct >= 80) return { grade: "A", accent: [16, 185, 129], label: "CEMERLANG TINGGI" };
  if (pct >= 70) return { grade: "A-", accent: [20, 184, 166], label: "CEMERLANG" };
  if (pct >= 65) return { grade: "B+", accent: [56, 189, 248], label: "KEPUJIAN TERTINGGI" };
  if (pct >= 60) return { grade: "B", accent: [59, 130, 246], label: "KEPUJIAN TINGGI" };
  if (pct >= 55) return { grade: "C+", accent: [245, 158, 11], label: "KEPUJIAN ATAS" };
  if (pct >= 50) return { grade: "C", accent: [245, 158, 11], label: "KEPUJIAN" };
  if (pct >= 45) return { grade: "D", accent: [249, 115, 22], label: "LULUS ATAS" };
  if (pct >= 40) return { grade: "E", accent: [249, 115, 22], label: "LULUS" };
  return { grade: "G", accent: [239, 68, 68], label: "KEEP PRACTISING!" };
}

function sanitizeCardText(str, maxLen = 28) {
  return String(str || "")
    .toUpperCase()
    .replace(/[^A-Z0-9 +\-/%:.!()@|_#]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = data.length;
  const out = new Uint8Array(12 + len);
  const view = new DataView(out.buffer);
  view.setUint32(0, len);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + len, crc32(out.subarray(4, 8 + len)));
  return out;
}

async function encodePngRGB(width, height, rgb) {
  const stride = width * 3 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * stride + 1);
  }
  const cs = new CompressionStream("deflate");
  const writer = cs.writable.getWriter();
  writer.write(raw);
  writer.close();
  const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());

  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIHDR = pngChunk("IHDR", ihdr);
  const cIDAT = pngChunk("IDAT", compressed);
  const cIEND = pngChunk("IEND", new Uint8Array(0));
  const total = new Uint8Array(sig.length + cIHDR.length + cIDAT.length + cIEND.length);
  let off = 0;
  for (const part of [sig, cIHDR, cIDAT, cIEND]) {
    total.set(part, off);
    off += part.length;
  }
  return total;
}

async function buildCompletionCardPng({
  subject,
  year,
  state,
  score,
  total,
  bestScore,
  isNewBest,
  studentName,
}) {
  const W = 800;
  const H = 450;
  const rgb = new Uint8Array(W * H * 3);
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;
  const { grade, accent, label } = getSpmGrade(pct);

  const blendPx = (x, y, r, g, b, a = 1) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const idx = (y * W + x) * 3;
    if (a >= 0.999) {
      rgb[idx] = r;
      rgb[idx + 1] = g;
      rgb[idx + 2] = b;
    } else {
      const inv = 1 - a;
      rgb[idx] = Math.round(rgb[idx] * inv + r * a);
      rgb[idx + 1] = Math.round(rgb[idx + 1] * inv + g * a);
      rgb[idx + 2] = Math.round(rgb[idx + 2] * inv + b * a);
    }
  };

  for (let y = 0; y < H; y++) {
    const t = y / H;
    const br = Math.round(11 + t * 14);
    const bg = Math.round(18 + t * 18);
    const bb = Math.round(36 + t * 24);
    for (let x = 0; x < W; x++) {
      const dx = x - 680;
      const dy = y - 80;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const glow = Math.max(0, 1 - dist / 340);
      const ga = glow * glow * 0.22;
      const idx = (y * W + x) * 3;
      rgb[idx] = Math.min(255, Math.round(br * (1 - ga) + accent[0] * ga));
      rgb[idx + 1] = Math.min(255, Math.round(bg * (1 - ga) + accent[1] * ga));
      rgb[idx + 2] = Math.min(255, Math.round(bb * (1 - ga) + accent[2] * ga));
    }
  }

  const fillRoundRect = (x0, y0, w, h, rad, r, g, b, a = 1) => {
    const x1 = x0 + w;
    const y1 = y0 + h;
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
        let inside = true;
        if (x < x0 + rad && y < y0 + rad) {
          inside = (x - (x0 + rad)) ** 2 + (y - (y0 + rad)) ** 2 <= rad * rad;
        } else if (x >= x1 - rad && y < y0 + rad) {
          inside = (x - (x1 - rad - 1)) ** 2 + (y - (y0 + rad)) ** 2 <= rad * rad;
        } else if (x < x0 + rad && y >= y1 - rad) {
          inside = (x - (x0 + rad)) ** 2 + (y - (y1 - rad - 1)) ** 2 <= rad * rad;
        } else if (x >= x1 - rad && y >= y1 - rad) {
          inside = (x - (x1 - rad - 1)) ** 2 + (y - (y1 - rad - 1)) ** 2 <= rad * rad;
        }
        if (inside) blendPx(x, y, r, g, b, a);
      }
    }
  };

  const drawText = (text, x0, y0, scale, r, g, b) => {
    const s = sanitizeCardText(text, 40);
    let cx = x0;
    for (let i = 0; i < s.length; i++) {
      const glyph = FONT_5X7[s[i]] || FONT_5X7[" "];
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (bits & (1 << (4 - col))) {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                blendPx(cx + col * scale + sx, y0 + row * scale + sy, r, g, b, 1);
              }
            }
          }
        }
      }
      cx += 6 * scale;
    }
    return cx - x0;
  };

  const textWidth = (text, scale) => sanitizeCardText(text, 40).length * 6 * scale - scale;

  fillRoundRect(28, 28, W - 56, H - 56, 22, 51, 65, 85, 0.9);
  fillRoundRect(30, 30, W - 60, H - 60, 20, 22, 33, 52, 0.96);
  fillRoundRect(46, 30, W - 92, 6, 3, accent[0], accent[1], accent[2], 1);

  const pillText = isNewBest ? "NEW HIGH SCORE!" : "QUIZ COMPLETED";
  const pillColor = isNewBest ? [245, 158, 11] : accent;
  const pillW = textWidth(pillText, 2) + 34;
  fillRoundRect(62, 62, pillW, 32, 16, pillColor[0], pillColor[1], pillColor[2], 1);
  drawText(pillText, 79, 71, 2, 15, 23, 42);

  const stateStr = sanitizeCardText(state, 22);
  const stateScale = stateStr.length > 14 ? 4 : stateStr.length > 10 ? 5 : 6;
  drawText(stateStr, 62, 114, stateScale, 248, 250, 252);

  const subStr = `${sanitizeCardText(subject, 16)} | SPM TRIAL ${year}`;
  drawText(subStr, 62, 174, 2, 148, 163, 184);

  fillRoundRect(610, 62, 128, 128, 20, accent[0], accent[1], accent[2], 0.16);
  fillRoundRect(612, 64, 124, 124, 18, 15, 23, 42, 0.85);
  const gScale = grade.length > 1 ? 6 : 7;
  const gw = textWidth(grade, gScale);
  const gx = 612 + Math.floor((124 - gw) / 2);
  const gy = 64 + Math.floor((96 - 7 * gScale) / 2);
  drawText(grade, gx, gy, gScale, accent[0], accent[1], accent[2]);
  const gLabel = "GRADE";
  const glw = textWidth(gLabel, 2);
  drawText(gLabel, 612 + Math.floor((124 - glw) / 2), 164, 2, 148, 163, 184);

  fillRoundRect(62, 214, W - 124, 2, 1, 51, 65, 85, 0.8);

  const scoreStr = `${score} / ${total}`;
  drawText(scoreStr, 62, 238, 7, 255, 255, 255);

  const pctStr = `${pct}%`;
  const pctW = textWidth(pctStr, 5);
  drawText(pctStr, W - 62 - pctW, 252, 5, accent[0], accent[1], accent[2]);

  drawText(label, 62, 300, 2, accent[0], accent[1], accent[2]);

  const barX = 62;
  const barY = 330;
  const barW = W - 124;
  const barH = 18;
  fillRoundRect(barX, barY, barW, barH, 9, 51, 65, 85, 1);
  const fillW = Math.max(barH, Math.round((barW * Math.min(100, Math.max(0, pct))) / 100));
  if (pct > 0) {
    fillRoundRect(barX, barY, fillW, barH, 9, accent[0], accent[1], accent[2], 1);
  }

  const stuStr = `STUDENT: ${sanitizeCardText(studentName || "SPM STUDENT", 16)}`;
  drawText(stuStr, 62, 376, 2, 203, 213, 225);

  const bestStr = `BEST: ${bestScore}/${total}`;
  drawText(bestStr, 390, 376, 2, 16, 185, 129);

  const tagStr = "@SPMBOOSTERBOT";
  const tagW = textWidth(tagStr, 2);
  drawText(tagStr, W - 62 - tagW, 376, 2, 100, 116, 139);

  return encodePngRGB(W, H, rgb);
}

// ---------- LEADERBOARD BACKEND (SCHOOL / DAERAH / STATE + MASKED MOE NAMES + PFP) ----------

async function queryLeaderboardData(
  env,
  {
    scope = "school",
    state = null,
    daerah = null,
    schoolCode = null,
    subject = "all",
    paperId = null,
    limit = 50,
    userId = null,
  } = {}
) {
  const validSubjects = new Set(["Biology", "Sejarah", "Physics"]);
  const subjFilter = subject && validSubjects.has(subject) ? subject : null;
  const validScopes = new Set(["school", "daerah", "state", "all"]);
  const activeScope = validScopes.has(scope) ? scope : "school";

  const viewer = userId ? await getUserProfile(env, userId) : null;
  const allowInternal = isInternalTester(userId);

  // Resolve target school / daerah / state defaulting to viewer's own profile
  let targetState = state || viewer?.state || null;
  let targetDaerah = daerah || viewer?.daerah || null;
  let targetSchoolCode = schoolCode || viewer?.school_code || null;
  let targetSchoolName = viewer?.school_name || null;

  // Prevent non-testers from ever querying internal testing school/state/daerah
  if (!allowInternal) {
    if (targetSchoolCode === INTERNAL_TEST_SCHOOL.code) targetSchoolCode = null;
    if (targetState === INTERNAL_TEST_SCHOOL.state) targetState = null;
    if (targetDaerah === INTERNAL_TEST_SCHOOL.daerah) targetDaerah = null;
  }

  let paperInfo = null;
  if (paperId) {
    paperInfo = await env.DB.prepare(
      "SELECT id, subject, year, state FROM papers WHERE id = ?"
    )
      .bind(paperId)
      .first();
  }

  // Build WHERE clauses
  const whereClauses = [
    "u.profile_completed = 1",
    "COALESCE(u.leaderboard_visible, 1) = 1",
    "LOWER(COALESCE(u.email, '')) LIKE '%@moe-dl.edu.my'",
  ];
  const binds = [];

  if (paperInfo) {
    whereClauses.push("ups.paper_id = ?");
    binds.push(paperInfo.id);
  } else {
    whereClauses.push("p.status = 'published'");
    if (subjFilter) {
      whereClauses.push("p.subject = ?");
      binds.push(subjFilter);
    }
  }

  let filterLabel = "Malaysia (All Schools)";
  let emptyReason = null;

  if (activeScope === "school") {
    if (!targetSchoolCode) {
      emptyReason = "Sign in and complete your school profile to view your School Leaderboard.";
    } else {
      whereClauses.push("u.school_code = ?");
      binds.push(targetSchoolCode);
      filterLabel = targetSchoolName || targetSchoolCode;
    }
  } else if (activeScope === "daerah") {
    whereClauses.push("COALESCE(u.school_code, '') != ?");
    binds.push(INTERNAL_TEST_SCHOOL.code);
    if (!targetDaerah || targetDaerah === INTERNAL_TEST_SCHOOL.daerah) {
      emptyReason = "Select a Daerah (PPD) to view its leaderboard.";
    } else {
      whereClauses.push("u.daerah = ?");
      binds.push(targetDaerah);
      if (targetState && targetState !== INTERNAL_TEST_SCHOOL.state) {
        whereClauses.push("u.state = ?");
        binds.push(targetState);
        filterLabel = `${targetDaerah}, ${targetState}`;
      } else {
        filterLabel = targetDaerah;
      }
    }
  } else if (activeScope === "state") {
    whereClauses.push("COALESCE(u.school_code, '') != ?");
    binds.push(INTERNAL_TEST_SCHOOL.code);
    if (!targetState || targetState === INTERNAL_TEST_SCHOOL.state) {
      emptyReason = "Select a State (Negeri) to view its leaderboard.";
    } else {
      whereClauses.push("u.state = ?");
      binds.push(targetState);
      filterLabel = targetState;
    }
  } else {
    // National ("all") strictly excludes internal testing school
    whereClauses.push("COALESCE(u.school_code, '') != ?");
    binds.push(INTERNAL_TEST_SCHOOL.code);
    filterLabel = "National (Malaysia)";
  }

  let allRows = [];
  if (!emptyReason) {
    const whereSql = whereClauses.join(" AND ");
    let sql;
    if (paperInfo) {
      sql = `SELECT ups.user_id,
                    u.moe_name,
                    u.first_name,
                    u.avatar_url,
                    u.school_name,
                    u.daerah,
                    u.state,
                    ups.best_score AS total_score,
                    ups.total_questions AS total_possible,
                    1 AS papers_done,
                    ups.attempts AS total_attempts,
                    ups.completed_at AS last_completed
             FROM user_paper_scores ups
             JOIN users u ON u.user_id = ups.user_id
             WHERE ${whereSql}
             ORDER BY total_score DESC,
                      (CAST(ups.best_score AS REAL) / MAX(1, ups.total_questions)) DESC,
                      ups.attempts ASC,
                      ups.completed_at ASC`;
    } else {
      sql = `SELECT ups.user_id,
                    u.moe_name,
                    u.first_name,
                    u.avatar_url,
                    u.school_name,
                    u.daerah,
                    u.state,
                    SUM(ups.best_score) AS total_score,
                    SUM(ups.total_questions) AS total_possible,
                    COUNT(ups.paper_id) AS papers_done,
                    SUM(ups.attempts) AS total_attempts,
                    MAX(ups.completed_at) AS last_completed
             FROM user_paper_scores ups
             JOIN papers p ON p.id = ups.paper_id
             JOIN users u ON u.user_id = ups.user_id
             WHERE ${whereSql}
             GROUP BY ups.user_id
             ORDER BY total_score DESC,
                      (CAST(SUM(ups.best_score) AS REAL) / MAX(1, SUM(ups.total_questions))) DESC,
                      papers_done DESC,
                      last_completed ASC`;
    }

    const res = await env.DB.prepare(sql).bind(...binds).all();
    allRows = (res.results || []).map((r, idx) => {
      const score = Number(r.total_score || 0);
      const possible = Math.max(1, Number(r.total_possible || 40));
      const pct = Math.round((score / possible) * 100);
      const rawName = r.moe_name || r.first_name || "MOE STUDENT";
      return {
        rank: idx + 1,
        is_me: userId ? Number(r.user_id) === Number(userId) : false,
        name: maskMoeName(rawName),
        initials: getInitials(rawName),
        avatar_url: r.avatar_url || null,
        school_name: r.school_name || "",
        daerah: r.daerah || "",
        state: r.state || "",
        total_score: score,
        total_possible: possible,
        accuracy: pct,
        papers_done: Number(r.papers_done || 0),
        attempts: Number(r.total_attempts || 0),
      };
    });
  }

  const myEntry = userId ? allRows.find((r) => r.is_me) || null : null;

  return {
    scope: activeScope,
    filter_label: filterLabel,
    empty_reason: emptyReason,
    state: targetState,
    daerah: targetDaerah,
    school_code: targetSchoolCode,
    subject: paperInfo ? paperInfo.subject : subjFilter || "all",
    paper: paperInfo,
    total_players: allRows.length,
    entries: allRows.slice(0, limit),
    me: myEntry,
    viewer: viewer
      ? {
          moe_name: viewer.moe_name || viewer.first_name || "Student",
          masked_name: maskMoeName(viewer.moe_name || viewer.first_name || "Student"),
          avatar_url: viewer.avatar_url || null,
          initials: getInitials(viewer.moe_name || viewer.first_name || "Student"),
          state: viewer.state || null,
          daerah: viewer.daerah || null,
          school_code: viewer.school_code || null,
          school_name: viewer.school_name || null,
          profile_completed: isUserVerified(viewer),
          is_internal_tester: allowInternal,
        }
      : null,
  };
}

async function sendTelegramLeaderboard(
  chatId,
  editMsgId,
  userId,
  subject,
  paperId,
  ctx,
  scope = "school"
) {
  const { env } = ctx;
  const activeScope = scope || "school";
  const data = await queryLeaderboardData(env, {
    scope: activeScope,
    subject: subject || "all",
    paperId,
    limit: 10,
    userId,
  });

  const scopeTitleMap = {
    school: "School Leaderboard",
    daerah: "Daerah Leaderboard",
    state: "State Leaderboard",
    all: "National Leaderboard",
  };

  let header = `${scopeTitleMap[data.scope] || "Leaderboard"} — ${data.filter_label}`;
  if (data.paper) {
    header += `\n${data.paper.subject} ${data.paper.year} (${data.paper.state})`;
  } else {
    header += `\nSubject: ${data.subject === "all" ? "All Subjects" : data.subject}`;
  }

  const lines = [header, ""];
  if (data.empty_reason) {
    lines.push(data.empty_reason);
  } else if (!data.entries.length) {
    lines.push("No completed papers in this ranking yet. Finish a Paper 1 quiz to claim #1.");
  } else {
    for (const e of data.entries) {
      const meTag = e.is_me ? " (You)" : "";
      const pLabel = data.paper
        ? `${e.accuracy}%`
        : `${e.accuracy}% | ${e.papers_done}p`;
      lines.push(`${e.rank}. ${e.name}${meTag} — ${e.total_score}/${e.total_possible} (${pLabel})`);
    }
  }

  if (data.me) {
    lines.push("");
    lines.push(
      `Your Rank: #${data.me.rank} of ${data.total_players} — ${data.me.total_score}/${data.me.total_possible} (${data.me.accuracy}%)`
    );
  }

  const lbUrl = await buildLeaderboardUrl(
    userId,
    ctx,
    data.paper ? data.paper.subject : data.subject,
    data.paper ? data.paper.id : null,
    data.scope
  );

  const subjKey = data.paper ? `p:${data.paper.id}` : data.subject;
  const scopeRow = [
    { text: data.scope === "school" ? "[School]" : "School", callback_data: `lbs:school:${subjKey}` },
    { text: data.scope === "daerah" ? "[Daerah]" : "Daerah", callback_data: `lbs:daerah:${subjKey}` },
    { text: data.scope === "state" ? "[State]" : "State", callback_data: `lbs:state:${subjKey}` },
  ];

  const filterRow = [
    { text: data.subject === "all" && !data.paper ? "[All]" : "All", callback_data: `lbs:${data.scope}:all` },
    { text: data.subject === "Biology" && !data.paper ? "[Bio]" : "Bio", callback_data: `lbs:${data.scope}:Biology` },
    { text: data.subject === "Sejarah" && !data.paper ? "[Sej]" : "Sej", callback_data: `lbs:${data.scope}:Sejarah` },
    { text: data.subject === "Physics" && !data.paper ? "[Phy]" : "Phy", callback_data: `lbs:${data.scope}:Physics` },
  ];

  const keyboard = [
    scopeRow,
    filterRow,
    [
      { text: "Open Leaderboard (Mini App)", web_app: { url: lbUrl } },
      { text: "Website", url: lbUrl },
    ],
  ];
  if (ctx.bot.subject) {
    keyboard.push([{ text: "Back to Quiz Menu", callback_data: "years" }]);
  }

  const method = editMsgId ? "editMessageText" : "sendMessage";
  const payload = {
    chat_id: chatId,
    text: lines.join("\n"),
    reply_markup: { inline_keyboard: keyboard },
  };
  if (editMsgId) payload.message_id = editMsgId;
  await tg(ctx, method, payload);
}

async function handleApiLeaderboard(url, env) {
  const userId = await verifyReviewAuth(url, env);
  const scope = url.searchParams.get("scope") || (userId ? "school" : "state");
  const state = url.searchParams.get("state") || null;
  const daerah = url.searchParams.get("daerah") || null;
  const schoolCode = url.searchParams.get("school_code") || null;
  const subject = url.searchParams.get("subject") || "all";
  const paperParam = url.searchParams.get("paper");
  const paperId = paperParam && /^\d+$/.test(paperParam) ? parseInt(paperParam, 10) : null;

  const [lb, papersRes] = await Promise.all([
    queryLeaderboardData(env, {
      scope,
      state,
      daerah,
      schoolCode,
      subject,
      paperId,
      limit: 50,
      userId,
    }),
    env.DB.prepare(
      `SELECT id, subject, year, state
       FROM papers
       WHERE status = 'published'
       ORDER BY subject ASC, year DESC, state ASC`
    ).all(),
  ]);

  const statesList = Object.keys(MALAYSIA_SCHOOLS).sort();
  const activeStateForDaerah = lb.state && MALAYSIA_SCHOOLS[lb.state] ? lb.state : statesList[0];
  const daerahsList = activeStateForDaerah ? Object.keys(MALAYSIA_SCHOOLS[activeStateForDaerah]).sort() : [];

  return jsonResponse({
    ...lb,
    available_states: statesList,
    available_daerahs: daerahsList,
    papers: papersRes.results || [],
  });
}

// ---------- MATURE EDITORIAL WEB PORTAL (SHARED STYLES + 4 DEDICATED PAGES) ----------

const EDITORIAL_CSS = `
  :root {
    --bg: #F7F7F5;
    --surface: #FFFFFF;
    --surface-subtle: #F2F1ED;
    --border: #E5E5E0;
    --border-strong: #D0CFC8;
    --ink: #141413;
    --ink-2: #4A4945;
    --muted: #76756F;
    --navy: #1D3557;
    --navy-hover: #142640;
    --navy-soft: #EDF1F7;
    --green: #1B6B4A;
    --green-soft: #EAF4EF;
    --red: #A62639;
    --red-soft: #FBECEF;
    --amber: #8A5A00;
    --amber-soft: #FDF5E6;
    --radius: 8px;
    --serif: Georgia, "Times New Roman", "Source Serif 4", serif;
    --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: var(--sans);
    font-size: 14px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  a { color: var(--navy); text-decoration: none; }
  a:hover { text-decoration: underline; }
  .num { font-variant-numeric: tabular-nums; }

  /* Shared Top Navigation */
  .topbar {
    position: sticky; top: 0; z-index: 30;
    background: rgba(255, 255, 255, 0.94);
    backdrop-filter: blur(8px);
    border-bottom: 1px solid var(--border);
  }
  .topbar-inner {
    max-width: 960px; margin: 0 auto;
    padding: 0 20px; height: 56px;
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
  }
  .brand {
    display: flex; align-items: center; gap: 10px;
    font-weight: 600; color: var(--ink); font-size: 15px; letter-spacing: -0.01em;
    text-decoration: none;
  }
  .brand:hover { text-decoration: none; }
  .brand-mark {
    width: 26px; height: 26px; border-radius: 6px;
    background: var(--navy); color: #FFFFFF;
    display: grid; place-items: center;
    font-family: var(--serif); font-size: 13px; font-weight: 700;
  }
  .nav-links { display: flex; align-items: center; gap: 4px; }
  .nav-link {
    padding: 6px 11px; border-radius: 6px;
    font-size: 13px; font-weight: 500; color: var(--ink-2);
    text-decoration: none; transition: background 0.12s, color 0.12s;
  }
  .nav-link:hover { background: var(--surface-subtle); color: var(--ink); text-decoration: none; }
  .nav-link.active { background: var(--navy-soft); color: var(--navy); font-weight: 600; }

  /* Main Container */
  .wrap { max-width: 960px; margin: 0 auto; padding: 28px 20px 64px; }
  .wrap-narrow { max-width: 600px; margin: 0 auto; padding: 28px 20px 64px; }

  .page-header {
    padding-bottom: 20px;
    margin-bottom: 22px;
    border-bottom: 1px solid var(--border);
  }
  .eyebrow {
    font-size: 11px; font-weight: 600; letter-spacing: 0.08em;
    text-transform: uppercase; color: var(--muted); margin-bottom: 6px;
  }
  h1.title {
    margin: 0; font-family: var(--serif); font-size: 28px;
    font-weight: 600; line-height: 1.2; letter-spacing: -0.015em; color: var(--ink);
  }
  .subtitle { margin: 8px 0 0; font-size: 14px; color: var(--ink-2); max-width: 640px; }

  /* Cards & Buttons */
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 22px;
  }
  .card + .card { margin-top: 16px; }

  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    border: 1px solid var(--border-strong);
    background: var(--surface); color: var(--ink);
    font-family: var(--sans); font-size: 13px; font-weight: 500;
    padding: 9px 15px; border-radius: 6px; cursor: pointer;
    text-decoration: none; transition: background 0.12s, border-color 0.12s;
  }
  .btn:hover { background: var(--surface-subtle); text-decoration: none; }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn-primary {
    background: var(--navy); color: #FFFFFF; border-color: var(--navy);
  }
  .btn-primary:hover { background: var(--navy-hover); border-color: var(--navy-hover); color: #FFFFFF; }
  .btn-sm { padding: 6px 11px; font-size: 12.5px; }

  .badge {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px;
    border: 1px solid transparent;
  }
  .badge-navy { background: var(--navy-soft); color: var(--navy); border-color: #D5DFEE; }
  .badge-green { background: var(--green-soft); color: var(--green); border-color: #CBE5D8; }
  .badge-red { background: var(--red-soft); color: var(--red); border-color: #F2CED5; }
  .badge-amber { background: var(--amber-soft); color: var(--amber); border-color: #EFE0BC; }
  .badge-muted { background: var(--surface-subtle); color: var(--ink-2); border-color: var(--border); }

  .avatar {
    width: 36px; height: 36px; border-radius: 50%; object-fit: cover;
    border: 1px solid var(--border); background: var(--navy-soft); color: var(--navy);
    display: inline-flex; align-items: center; justify-content: center;
    font-size: 12px; font-weight: 600; flex-shrink: 0; overflow: hidden;
  }
  .avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }

  .notice {
    padding: 12px 14px; border-radius: 6px; font-size: 13px; line-height: 1.5;
    border: 1px solid var(--border); background: var(--surface-subtle); color: var(--ink-2);
  }
  .notice-error { background: var(--red-soft); border-color: #F2CED5; color: var(--red); }
  .notice-ok { background: var(--green-soft); border-color: #CBE5D8; color: var(--green); }

  .field { margin-bottom: 16px; }
  .field label {
    display: block; font-size: 12.5px; font-weight: 600; color: var(--ink);
    margin-bottom: 6px;
  }
  .input, .select {
    width: 100%; padding: 9px 12px; border-radius: 6px;
    border: 1px solid var(--border-strong); background: var(--surface); color: var(--ink);
    font-family: var(--sans); font-size: 14px; outline: none;
  }
  .input:focus, .select:focus { border-color: var(--navy); box-shadow: 0 0 0 2px rgba(29, 53, 87, 0.12); }

  @media (max-width: 640px) {
    .topbar-inner { padding: 0 14px; }
    .wrap, .wrap-narrow { padding: 20px 14px 48px; }
    h1.title { font-size: 23px; }
    .nav-link { padding: 6px 8px; font-size: 12.5px; }
  }
`;

function renderLandingHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>SPM Booster — Paper 1 Practice Portal</title>
<style>
  ${EDITORIAL_CSS}
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 20px; }
  .bot-card { display: flex; flex-direction: column; justify-content: space-between; gap: 14px; }
  .bot-card h3 { margin: 0 0 4px; font-family: var(--serif); font-size: 18px; font-weight: 600; }
  .bot-card p { margin: 0; font-size: 13px; color: var(--ink-2); }
  .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 16px; }
  .step-num { font-size: 11px; font-weight: 700; color: var(--navy); letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 4px; }
  .step-title { font-weight: 600; font-size: 14px; margin-bottom: 4px; }
  .step-desc { font-size: 13px; color: var(--ink-2); margin: 0; }
  @media (max-width: 720px) { .grid-3, .steps { grid-template-columns: 1fr; } }
</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/">
        <span class="brand-mark">S</span>
        <span>SPM Booster</span>
      </a>
      <nav class="nav-links">
        <a class="nav-link active" href="/">Overview</a>
        <a class="nav-link" href="/leaderboard">Leaderboard</a>
        <a class="nav-link" href="https://t.me/spmboosterbot" target="_blank" rel="noopener">Telegram Hub</a>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <div class="page-header">
      <div class="eyebrow">Internal Testing Portal &middot; MOE Malaysia</div>
      <h1 class="title">SPM Paper 1 Trial Practice &amp; Rankings</h1>
      <p class="subtitle">Timed Paper 1 objective drills delivered through Telegram, backed by mistake review and verified School, Daerah, and State leaderboards.</p>
    </div>

    <div class="card">
      <div class="eyebrow">Access Requirement</div>
      <div style="font-weight:600; font-size:15px; margin-bottom:6px;">Verified @moe-dl.edu.my Account Required</div>
      <p style="margin:0; font-size:13.5px; color:var(--ink-2);">
        <strong>100% Free Forever</strong> — no fees or subscriptions, and new SPM Paper 1 question sets are added and updated from time to time. New students can try <strong>1 full Paper 1 set</strong> immediately, then verify their official <strong>@moe-dl.edu.my</strong> Google account (via Telegram Mini App or Website) to unlock unlimited sets, Mistake Review, and School, Daerah, and State leaderboards.
      </p>
      <div class="steps">
        <div>
          <div class="step-num">Step 01</div>
          <div class="step-title">Start Bot on Telegram</div>
          <p class="step-desc">Open @spmboosterbot or any subject bot to receive your verification link.</p>
        </div>
        <div>
          <div class="step-num">Step 02</div>
          <div class="step-title">Verify MOE Account</div>
          <p class="step-desc">Sign in with Google using your @moe-dl.edu.my email and select your school.</p>
        </div>
        <div>
          <div class="step-num">Step 03</div>
          <div class="step-title">Practise &amp; Review</div>
          <p class="step-desc">Attempt state trial papers, review mistakes online, and track your standings.</p>
        </div>
      </div>
    </div>

    <div class="grid-3">
      <div class="card bot-card">
        <div>
          <div class="eyebrow">Science</div>
          <h3>Biology Paper 1</h3>
          <p>State trial papers and model sets with instant diagram polls and answer keys.</p>
        </div>
        <a class="btn btn-primary" href="https://t.me/bio_spmboosterbot?start=quiz" target="_blank" rel="noopener">Open @bio_spmboosterbot</a>
      </div>
      <div class="card bot-card">
        <div>
          <div class="eyebrow">Science</div>
          <h3>Physics Paper 1</h3>
          <p>Full 2026 state trial collection covering 15 states, SBP, MRSM, and YIK.</p>
        </div>
        <a class="btn btn-primary" href="https://t.me/phy_spmboosterbot?start=quiz" target="_blank" rel="noopener">Open @phy_spmboosterbot</a>
      </div>
      <div class="card bot-card">
        <div>
          <div class="eyebrow">Core</div>
          <h3>Sejarah Paper 1</h3>
          <p>23 state trial &amp; PPC sets with automatic progress saving and mistake review.</p>
        </div>
        <a class="btn btn-primary" href="https://t.me/sej_spmboosterbot?start=quiz" target="_blank" rel="noopener">Open @sej_spmboosterbot</a>
      </div>
    </div>
  </main>
</body>
</html>`;
}

function renderSetupHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Account Verification &amp; Profile — SPM Booster</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  ${EDITORIAL_CSS}
  .step-card { position: relative; }
  .step-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  .step-title-row { display: flex; align-items: center; gap: 10px; }
  .step-circle {
    width: 24px; height: 24px; border-radius: 50%;
    border: 1px solid var(--border-strong); background: var(--surface-subtle);
    color: var(--ink-2); font-size: 12px; font-weight: 700;
    display: grid; place-items: center; flex-shrink: 0;
  }
  .step-circle.done { background: var(--green); border-color: var(--green); color: #FFFFFF; }
  .step-circle.active { background: var(--navy); border-color: var(--navy); color: #FFFFFF; }
  .step-heading { font-weight: 600; font-size: 15px; }

  .user-chip {
    display: flex; align-items: center; gap: 12px;
    padding: 12px 14px; border: 1px solid var(--border);
    border-radius: 7px; background: var(--surface-subtle);
  }
  .user-meta { min-width: 0; }
  .user-name { font-weight: 600; font-size: 14px; color: var(--ink); word-break: break-word; }
  .user-sub { font-size: 12.5px; color: var(--ink-2); word-break: break-all; }

  .google-btn {
    width: 100%; padding: 11px 16px; border-radius: 7px;
    border: 1px solid var(--border-strong); background: #FFFFFF; color: var(--ink);
    font-family: var(--sans); font-size: 14px; font-weight: 500;
    display: inline-flex; align-items: center; justify-content: center; gap: 10px;
    cursor: pointer; transition: background 0.12s, border-color 0.12s;
  }
  .google-btn:hover { background: var(--surface-subtle); border-color: var(--navy); }

  .search-wrap { position: relative; }
  .school-results {
    margin-top: 6px; border: 1px solid var(--border); border-radius: 6px;
    background: var(--surface); max-height: 230px; overflow-y: auto;
  }
  .school-item {
    padding: 9px 12px; border-bottom: 1px solid var(--border);
    cursor: pointer; transition: background 0.1s;
  }
  .school-item:last-child { border-bottom: none; }
  .school-item:hover, .school-item.selected { background: var(--navy-soft); }
  .school-item-name { font-size: 13.5px; font-weight: 600; color: var(--ink); }
  .school-item-meta { font-size: 12px; color: var(--muted); }
  .selected-school-box {
    margin-top: 8px; padding: 10px 12px; border-radius: 6px;
    background: var(--navy-soft); border: 1px solid #C8D6EA;
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
  }
  .toggle-row {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
  }
  .switch {
    position: relative; display: inline-block; width: 44px; height: 24px; flex-shrink: 0;
  }
  .switch input { opacity: 0; width: 0; height: 0; }
  .slider {
    position: absolute; cursor: pointer; inset: 0; background: #CFCFC9;
    border-radius: 999px; transition: background 0.16s;
  }
  .slider:before {
    content: ""; position: absolute; height: 18px; width: 18px; left: 3px; bottom: 3px;
    background: #FFFFFF; border-radius: 50%; transition: transform 0.16s;
  }
  .switch input:checked + .slider { background: var(--navy); }
  .switch input:checked + .slider:before { transform: translateX(20px); }
  .hidden { display: none !important; }
</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/">
        <span class="brand-mark">S</span>
        <span>SPM Booster</span>
      </a>
      <nav class="nav-links" id="topNav">
        <a class="nav-link active" id="navSetup" href="/setup">Profile</a>
        <a class="nav-link" id="navLeaderboard" href="/leaderboard">Leaderboard</a>
        <a class="nav-link" id="navReview" href="/review">Review</a>
      </nav>
    </div>
  </header>

  <main class="wrap-narrow">
    <div class="page-header">
      <div class="eyebrow">Internal Testing &middot; Account Verification</div>
      <h1 class="title">Student Profile Setup</h1>
      <p class="subtitle">Link your official <strong>@moe-dl.edu.my</strong> Google account to your Telegram profile and select your school. <strong>Free forever</strong> — no payment required, with new question sets updated from time to time.</p>
    </div>

    <div id="globalNotice" class="notice hidden" style="margin-bottom:16px;"></div>

    <div id="loadingBox" class="card" style="text-align:center; color:var(--muted); padding:32px;">
      Verifying your Telegram session...
    </div>

    <div id="noSessionBox" class="card hidden">
      <div style="font-weight:600; font-size:15px; margin-bottom:6px;">Open From Telegram First</div>
      <p style="margin:0 0 16px; color:var(--ink-2); font-size:13.5px;">
        To securely bind your Google MOE account to your Telegram ID, open this page using the verification button inside <strong>@spmboosterbot</strong>.
      </p>
      <a class="btn btn-primary" href="https://t.me/spmboosterbot?start=verify">Open @spmboosterbot</a>
    </div>

    <div id="setupFlow" class="hidden">
      <!-- STEP 1: GOOGLE MOE SIGN-IN -->
      <section class="card step-card" id="step1Card">
        <div class="step-head">
          <div class="step-title-row">
            <span class="step-circle active" id="step1Circle">1</span>
            <span class="step-heading">Google MOE Account (@moe-dl.edu.my)</span>
          </div>
          <span class="badge badge-muted" id="step1Badge">Required</span>
        </div>

        <div id="step1Unverified">
          <p style="margin:0 0 14px; font-size:13.5px; color:var(--ink-2);">
            Only verified Ministry of Education student accounts ending in <strong>@moe-dl.edu.my</strong> are permitted. Personal Gmail accounts will be rejected.
          </p>
          <button type="button" class="google-btn" id="googleSignInBtn">
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
            <span>Sign in with Google (@moe-dl.edu.my)</span>
          </button>
          <div id="tmaWaitingBox" class="notice hidden" style="margin-top:12px;">
            Waiting for Google sign-in in your browser... Once finished, return to this screen and it will continue automatically.
          </div>
        </div>

        <div id="step1Verified" class="hidden">
          <div class="user-chip">
            <div class="avatar" id="verifiedAvatar"></div>
            <div class="user-meta">
              <div class="user-name" id="verifiedMoeName"></div>
              <div class="user-sub" id="verifiedEmail"></div>
              <div class="user-sub" style="margin-top:2px;">Leaderboard display: <strong id="verifiedMasked"></strong></div>
            </div>
          </div>
        </div>
      </section>

      <!-- STEP 2: SCHOOL PROFILE -->
      <section class="card step-card" id="step2Card" style="margin-top:16px;">
        <div class="step-head">
          <div class="step-title-row">
            <span class="step-circle" id="step2Circle">2</span>
            <span class="step-heading">State, Daerah &amp; School</span>
          </div>
          <span class="badge badge-muted" id="step2Badge">Locked</span>
        </div>

        <div id="step2LockedMsg" class="notice">
          Complete Step 1 (Google MOE sign-in) first to select your State, Daerah, and School.
        </div>

        <form id="profileForm" class="hidden">
          <div class="field">
            <label for="stateSelect">State (Negeri)</label>
            <select id="stateSelect" class="select" required>
              <option value="">Select State...</option>
            </select>
          </div>

          <div class="field">
            <label for="daerahSelect">Daerah (PPD)</label>
            <select id="daerahSelect" class="select" required disabled>
              <option value="">Select State first...</option>
            </select>
          </div>

          <div class="field">
            <label for="schoolSearch">Search School</label>
            <div class="search-wrap">
              <input id="schoolSearch" class="input" type="text" placeholder="Type school name or code (e.g. Horley Methodist, San Min, AEB5168)..." autocomplete="off" disabled>
              <div id="schoolResults" class="school-results hidden"></div>
            </div>
            <div id="selectedSchoolBox" class="selected-school-box hidden">
              <div>
                <div style="font-size:13.5px; font-weight:600; color:var(--navy);" id="selectedSchoolName"></div>
                <div style="font-size:12px; color:var(--ink-2);" id="selectedSchoolMeta"></div>
              </div>
              <button type="button" class="btn btn-sm" id="clearSchoolBtn">Change</button>
            </div>
          </div>

          <div id="formError" class="notice notice-error hidden" style="margin-bottom:14px;"></div>

          <button type="submit" class="btn btn-primary" id="saveProfileBtn" style="width:100%; padding:11px 16px;">
            Save Profile &amp; Unlock Bot
          </button>
        </form>

        <div id="profileDoneBox" class="hidden" style="margin-top:16px;">
          <div class="notice notice-ok" style="margin-bottom:14px;">
            <strong>Profile Active.</strong> Your Telegram account is verified and unlocked across all SPM Booster bots.
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <a class="btn btn-primary" id="goLeaderboardBtn" href="/leaderboard">Open Leaderboard</a>
            <a class="btn" id="goReviewBtn" href="/review">Mistake Review</a>
            <button type="button" class="btn hidden" id="closeTmaBtn">Return to Telegram</button>
          </div>
        </div>
      </section>

      <!-- ADMIN ONLY: LEADERBOARD VISIBILITY SWITCH (m-10303917@moe-dl.edu.my ONLY) -->
      <section class="card hidden" id="adminVisCard" style="margin-top:16px;">
        <div class="toggle-row">
          <div>
            <div class="eyebrow" style="margin-bottom:4px;">Admin Control</div>
            <div style="font-weight:600; font-size:14.5px; color:var(--ink);">Leaderboard Visibility</div>
            <div style="font-size:12.5px; color:var(--ink-2); margin-top:2px;" id="adminVisDesc">
              Visible on leaderboards. Turn off to hide your account from all rankings.
            </div>
          </div>
          <label class="switch" aria-label="Toggle Leaderboard Visibility">
            <input type="checkbox" id="adminVisToggle" checked>
            <span class="slider"></span>
          </label>
        </div>
      </section>
    </div>
  </main>

<script>
(function() {
  const tgApp = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const isMiniApp = Boolean(tgApp && tgApp.initData);
  if (tgApp) {
    try { tgApp.ready(); tgApp.expand(); } catch {}
  }

  const urlParams = new URLSearchParams(window.location.search);
  let authTok = {
    u: urlParams.get("u") || "",
    exp: urlParams.get("exp") || "",
    sig: urlParams.get("sig") || "",
  };

  let meData = null;
  let selectedSchool = null;
  let searchTimer = null;
  let pollTimer = null;

  const $ = (id) => document.getElementById(id);

  function qsAuth() {
    if (!authTok.u || !authTok.exp || !authTok.sig) return "";
    return "u=" + encodeURIComponent(authTok.u) + "&exp=" + encodeURIComponent(authTok.exp) + "&sig=" + encodeURIComponent(authTok.sig);
  }

  function updateNavLinks() {
    const q = qsAuth();
    if (!q) return;
    $("navSetup").href = "/setup?" + q;
    $("navLeaderboard").href = "/leaderboard?" + q;
    $("navReview").href = "/review?" + q;
    $("goLeaderboardBtn").href = "/leaderboard?" + q;
    $("goReviewBtn").href = "/review?" + q;
  }

  function showNotice(msg, type) {
    const el = $("globalNotice");
    el.textContent = msg;
    el.className = "notice " + (type === "error" ? "notice-error" : type === "ok" ? "notice-ok" : "");
    el.classList.remove("hidden");
  }

  function renderAvatar(el, avatarUrl, name) {
    el.innerHTML = "";
    const initials = (name || "S").trim().split(/\\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
    if (avatarUrl) {
      const img = document.createElement("img");
      img.src = avatarUrl;
      img.referrerPolicy = "no-referrer";
      img.alt = "";
      img.onerror = () => { el.textContent = initials; };
      el.appendChild(img);
    } else {
      el.textContent = initials;
    }
  }

  async function initSession() {
    if ((!authTok.u || !authTok.sig) && isMiniApp) {
      try {
        const res = await fetch("/api/tma/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData: tgApp.initData }),
        });
        const data = await res.json();
        if (res.ok && data.u) {
          authTok = { u: data.u, exp: data.exp, sig: data.sig };
        }
      } catch {}
    }

    if (!authTok.u || !authTok.sig) {
      $("loadingBox").classList.add("hidden");
      $("noSessionBox").classList.remove("hidden");
      return;
    }

    updateNavLinks();
    await loadMe();
  }

  async function loadMe() {
    const res = await fetch("/api/me?" + qsAuth());
    const data = await res.json();
    $("loadingBox").classList.add("hidden");

    if (!res.ok || !data.authenticated) {
      $("noSessionBox").classList.remove("hidden");
      return;
    }

    meData = data;
    $("setupFlow").classList.remove("hidden");
    const u = data.user;

    // Populate states dropdown
    const stateSel = $("stateSelect");
    stateSel.innerHTML = '<option value="">Select State...</option>';
    for (const st of data.states || []) {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st;
      stateSel.appendChild(opt);
    }

    if (u.email_verified) {
      $("step1Unverified").classList.add("hidden");
      $("step1Verified").classList.remove("hidden");
      $("step1Circle").className = "step-circle done";
      $("step1Circle").textContent = "✓";
      $("step1Badge").className = "badge badge-green";
      $("step1Badge").textContent = "Verified";

      renderAvatar($("verifiedAvatar"), u.avatar_url, u.moe_name);
      $("verifiedMoeName").textContent = u.moe_name || "";
      $("verifiedEmail").textContent = u.email || "";
      $("verifiedMasked").textContent = u.masked_name || "";

      // Unlock Step 2
      $("step2LockedMsg").classList.add("hidden");
      $("profileForm").classList.remove("hidden");
      $("step2Circle").className = u.profile_completed ? "step-circle done" : "step-circle active";
      $("step2Circle").textContent = u.profile_completed ? "✓" : "2";
      $("step2Badge").className = u.profile_completed ? "badge badge-green" : "badge badge-navy";
      $("step2Badge").textContent = u.profile_completed ? "Completed" : "Required";

      if (u.state) {
        stateSel.value = u.state;
        await loadDaerahs(u.state, u.daerah);
      }
      if (u.school_name && u.state && u.daerah) {
        setSelectedSchool({
          code: u.school_code || "",
          name: u.school_name,
          state: u.state,
          daerah: u.daerah,
        });
      }
      if (u.profile_completed) {
        $("profileDoneBox").classList.remove("hidden");
        $("saveProfileBtn").textContent = "Update Profile";
        if (isMiniApp) $("closeTmaBtn").classList.remove("hidden");
      }
      if (u.is_super_admin_moe) {
        $("adminVisCard").classList.remove("hidden");
        $("adminVisToggle").checked = Boolean(u.leaderboard_visible);
        $("adminVisDesc").textContent = u.leaderboard_visible
          ? "Visible on leaderboards. Turn off to hide your account from all rankings."
          : "Hidden from all leaderboards. Turn on to appear in rankings again.";
      } else {
        $("adminVisCard").classList.add("hidden");
      }
    } else {
      $("step1Unverified").classList.remove("hidden");
      $("step1Verified").classList.add("hidden");
      $("step2LockedMsg").classList.remove("hidden");
      $("profileForm").classList.add("hidden");
    }
  }

  $("googleSignInBtn").addEventListener("click", async () => {
    if (isMiniApp) {
      $("googleSignInBtn").disabled = true;
      try {
        const res = await fetch("/api/auth/start-handoff", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(authTok),
        });
        const data = await res.json();
        if (!res.ok || !data.auth_url) {
          showNotice(data.error || "Unable to start Google sign-in.", "error");
          $("googleSignInBtn").disabled = false;
          return;
        }
        $("tmaWaitingBox").classList.remove("hidden");
        tgApp.openLink(data.auth_url);
        if (pollTimer) clearInterval(pollTimer);
        pollTimer = setInterval(async () => {
          try {
            const stRes = await fetch("/api/auth/status?state=" + encodeURIComponent(data.state));
            const stData = await stRes.json();
            if (stData.status === "done") {
              clearInterval(pollTimer);
              $("tmaWaitingBox").classList.add("hidden");
              $("googleSignInBtn").disabled = false;
              await loadMe();
            } else if (stData.status === "error") {
              clearInterval(pollTimer);
              $("tmaWaitingBox").classList.add("hidden");
              $("googleSignInBtn").disabled = false;
              showNotice(stData.error || "Sign-in failed.", "error");
            }
          } catch {}
        }, 1600);
      } catch {
        $("googleSignInBtn").disabled = false;
      }
    } else {
      window.location.href = "/auth/google/start?" + qsAuth() + "&mode=web";
    }
  });

  async function loadDaerahs(stateVal, preselectDaerah) {
    const dSel = $("daerahSelect");
    const sInput = $("schoolSearch");
    clearSelectedSchool();
    $("schoolResults").classList.add("hidden");

    if (!stateVal) {
      dSel.innerHTML = '<option value="">Select State first...</option>';
      dSel.disabled = true;
      sInput.disabled = true;
      return;
    }

    const res = await fetch("/api/schools?state=" + encodeURIComponent(stateVal) + "&" + qsAuth());
    const data = await res.json();
    dSel.innerHTML = '<option value="">Select Daerah (PPD)...</option>';
    for (const d of data.daerahs || []) {
      const opt = document.createElement("option");
      opt.value = d;
      opt.textContent = d;
      dSel.appendChild(opt);
    }
    dSel.disabled = false;
    if (preselectDaerah) {
      dSel.value = preselectDaerah;
      sInput.disabled = false;
    } else if ((data.daerahs || []).length === 1) {
      dSel.value = data.daerahs[0];
      sInput.disabled = false;
      fetchSchools();
    } else {
      sInput.disabled = true;
    }
  }

  $("stateSelect").addEventListener("change", (e) => loadDaerahs(e.target.value, null));

  $("daerahSelect").addEventListener("change", (e) => {
    clearSelectedSchool();
    const hasDaerah = Boolean(e.target.value);
    $("schoolSearch").disabled = !hasDaerah;
    $("schoolSearch").value = "";
    if (hasDaerah) {
      fetchSchools();
    } else {
      $("schoolResults").classList.add("hidden");
    }
  });

  async function fetchSchools() {
    const st = $("stateSelect").value;
    const d = $("daerahSelect").value;
    const q = $("schoolSearch").value.trim();
    if (!st || !d) return;

    const url = "/api/schools?state=" + encodeURIComponent(st) + "&daerah=" + encodeURIComponent(d) + "&q=" + encodeURIComponent(q) + "&" + qsAuth();
    const res = await fetch(url);
    const data = await res.json();
    const box = $("schoolResults");
    box.innerHTML = "";

    const list = data.schools || [];
    for (const sch of list) {
      const row = document.createElement("div");
      row.className = "school-item";
      row.innerHTML = '<div class="school-item-name"></div><div class="school-item-meta"></div>';
      row.querySelector(".school-item-name").textContent = sch.name;
      row.querySelector(".school-item-meta").textContent = sch.code + " · " + sch.daerah + ", " + sch.state;
      row.addEventListener("click", () => {
        setSelectedSchool(sch);
        box.classList.add("hidden");
      });
      box.appendChild(row);
    }

    // Clean custom school fallback if student's school is not listed yet (never for Internal Testing)
    if (q.length >= 3 && st !== "Internal Testing" && !q.toUpperCase().includes("INTERNAL TESTING")) {
      const customName = q.toUpperCase();
      const exactExists = list.some((s) => s.name.toUpperCase() === customName);
      if (!exactExists) {
        const row = document.createElement("div");
        row.className = "school-item";
        row.innerHTML = '<div class="school-item-name"></div><div class="school-item-meta">School not listed? Use this official name</div>';
        row.querySelector(".school-item-name").textContent = "Use: " + customName;
        row.addEventListener("click", () => {
          setSelectedSchool({ code: "CUSTOM", name: customName, state: st, daerah: d });
          box.classList.add("hidden");
        });
        box.appendChild(row);
      }
    }

    if (!box.children.length) {
      box.innerHTML = '<div style="padding:12px; color:var(--muted); font-size:13px;">No matching schools found. Type your full school name (e.g. SMK ...) to add it.</div>';
    }
    box.classList.remove("hidden");
  }

  $("schoolSearch").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(fetchSchools, 180);
  });
  $("schoolSearch").addEventListener("focus", () => {
    if ($("daerahSelect").value && !selectedSchool) fetchSchools();
  });

  function setSelectedSchool(sch) {
    selectedSchool = sch;
    $("selectedSchoolName").textContent = sch.name;
    $("selectedSchoolMeta").textContent = (sch.code ? sch.code + " · " : "") + sch.daerah + ", " + sch.state;
    $("selectedSchoolBox").classList.remove("hidden");
    $("schoolSearch").classList.add("hidden");
  }

  function clearSelectedSchool() {
    selectedSchool = null;
    $("selectedSchoolBox").classList.add("hidden");
    $("schoolSearch").classList.remove("hidden");
  }

  $("clearSchoolBtn").addEventListener("click", () => {
    clearSelectedSchool();
    $("schoolSearch").focus();
    fetchSchools();
  });

  $("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("formError");
    errEl.classList.add("hidden");

    const st = $("stateSelect").value;
    const d = $("daerahSelect").value;
    if (!st || !d || !selectedSchool) {
      errEl.textContent = "Please select your State, Daerah, and School from the search list.";
      errEl.classList.remove("hidden");
      return;
    }

    $("saveProfileBtn").disabled = true;
    $("saveProfileBtn").textContent = "Saving...";
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...authTok,
          state: st,
          daerah: d,
          school_code: selectedSchool.code,
          school_name: selectedSchool.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        errEl.textContent = data.error || "Could not save profile.";
        errEl.classList.remove("hidden");
      } else {
        $("step2Circle").className = "step-circle done";
        $("step2Circle").textContent = "✓";
        $("step2Badge").className = "badge badge-green";
        $("step2Badge").textContent = "Completed";
        $("profileDoneBox").classList.remove("hidden");
        if (isMiniApp) $("closeTmaBtn").classList.remove("hidden");
      }
    } catch {
      errEl.textContent = "Network error while saving profile.";
      errEl.classList.remove("hidden");
    } finally {
      $("saveProfileBtn").disabled = false;
      $("saveProfileBtn").textContent = "Update Profile";
    }
  });

  $("adminVisToggle").addEventListener("change", async (e) => {
    const visible = e.target.checked;
    e.target.disabled = true;
    try {
      const res = await fetch("/api/visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...authTok, visible }),
      });
      const data = await res.json();
      if (!res.ok) {
        e.target.checked = !visible;
        showNotice(data.error || "Could not update visibility.", "error");
      } else {
        $("adminVisDesc").textContent = data.leaderboard_visible
          ? "Visible on leaderboards. Turn off to hide your account from all rankings."
          : "Hidden from all leaderboards. Turn on to appear in rankings again.";
      }
    } catch {
      e.target.checked = !visible;
    } finally {
      e.target.disabled = false;
    }
  });

  $("closeTmaBtn").addEventListener("click", () => {
    if (tgApp) tgApp.close();
  });

  initSession();
})();
</script>
</body>
</html>`;
}

function renderLeaderboardHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Leaderboard — SPM Booster</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  ${EDITORIAL_CSS}
  .scope-tabs {
    display: inline-flex; background: var(--surface-subtle);
    border: 1px solid var(--border); border-radius: 7px; padding: 3px; gap: 2px;
    margin-bottom: 16px; flex-wrap: wrap;
  }
  .scope-tab {
    border: none; background: transparent; color: var(--ink-2);
    font-family: var(--sans); font-size: 13px; font-weight: 500;
    padding: 7px 14px; border-radius: 5px; cursor: pointer;
  }
  .scope-tab:hover { color: var(--ink); }
  .scope-tab.active { background: var(--surface); color: var(--navy); font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,0.06); }

  .filter-bar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
    margin-bottom: 18px;
  }
  .pill-group { display: flex; flex-wrap: wrap; gap: 6px; }
  .pill {
    border: 1px solid var(--border-strong); background: var(--surface); color: var(--ink-2);
    font-family: var(--sans); font-size: 12.5px; font-weight: 500;
    padding: 6px 12px; border-radius: 999px; cursor: pointer;
  }
  .pill:hover { border-color: var(--navy); color: var(--ink); }
  .pill.active { background: var(--navy); border-color: var(--navy); color: #FFFFFF; }
  .filter-select { width: auto; min-width: 170px; padding: 6px 10px; font-size: 13px; }

  .standing-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    flex-wrap: wrap; padding: 14px 18px; margin-bottom: 16px;
    background: var(--navy-soft); border: 1px solid #CFDCEB; border-radius: var(--radius);
  }
  .standing-left { display: flex; align-items: center; gap: 12px; }
  .standing-stats { display: flex; gap: 20px; align-items: center; }
  .stat-cell { text-align: right; }
  .stat-val { font-size: 17px; font-weight: 700; color: var(--navy); }
  .stat-lbl { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ink-2); }

  .table-card { padding: 0; overflow: hidden; }
  .table-header {
    padding: 14px 18px; border-bottom: 1px solid var(--border);
    display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  }
  .table-title { font-weight: 600; font-size: 15px; color: var(--ink); }
  .table-sub { font-size: 12.5px; color: var(--muted); }

  table.lb-table { width: 100%; border-collapse: collapse; }
  table.lb-table th {
    text-align: left; font-size: 11.5px; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.05em; color: var(--muted);
    padding: 10px 16px; background: var(--surface-subtle);
    border-bottom: 1px solid var(--border);
  }
  table.lb-table td {
    padding: 12px 16px; border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }
  table.lb-table tr:last-child td { border-bottom: none; }
  table.lb-table tr.is-me { background: #F4F7FB; }
  table.lb-table tr.rank-1 td:first-child { box-shadow: inset 3px 0 0 #B58900; }
  table.lb-table tr.rank-2 td:first-child { box-shadow: inset 3px 0 0 #8A94A6; }
  table.lb-table tr.rank-3 td:first-child { box-shadow: inset 3px 0 0 #A46A3D; }

  .rank-num { font-weight: 700; font-size: 14px; color: var(--ink); width: 44px; }
  .student-cell { display: flex; align-items: center; gap: 11px; }
  .student-name { font-weight: 600; font-size: 13.5px; color: var(--ink); letter-spacing: 0.01em; }
  .student-school { font-size: 12px; color: var(--muted); margin-top: 1px; }
  .score-col { text-align: right; font-weight: 600; color: var(--ink); }
  .acc-col { text-align: right; color: var(--ink-2); }
  .empty-state { padding: 40px 20px; text-align: center; color: var(--muted); font-size: 13.5px; }
  .hidden { display: none !important; }

  @media (max-width: 640px) {
    .hide-sm { display: none; }
    table.lb-table th, table.lb-table td { padding: 10px 10px; }
    .filter-select { width: 100%; }
  }
</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/">
        <span class="brand-mark">S</span>
        <span>SPM Booster</span>
      </a>
      <nav class="nav-links">
        <a class="nav-link" id="navSetup" href="/setup">Profile</a>
        <a class="nav-link active" id="navLeaderboard" href="/leaderboard">Leaderboard</a>
        <a class="nav-link" id="navReview" href="/review">Review</a>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <div class="page-header">
      <div class="eyebrow">Verified MOE Rankings</div>
      <h1 class="title">Leaderboard</h1>
      <p class="subtitle">Compare Paper 1 performance across your School, Daerah (PPD), and State. Student names are masked for privacy.</p>
    </div>

    <div class="scope-tabs" role="tablist">
      <button type="button" class="scope-tab" data-scope="school">School</button>
      <button type="button" class="scope-tab" data-scope="daerah">Daerah</button>
      <button type="button" class="scope-tab" data-scope="state">State (Negeri)</button>
      <button type="button" class="scope-tab" data-scope="all">National</button>
    </div>

    <div class="filter-bar">
      <div class="pill-group" id="subjectPills">
        <button type="button" class="pill active" data-subj="all">All Subjects</button>
        <button type="button" class="pill" data-subj="Biology">Biology</button>
        <button type="button" class="pill" data-subj="Sejarah">Sejarah</button>
        <button type="button" class="pill" data-subj="Physics">Physics</button>
      </div>
      <select id="stateFilter" class="select filter-select hidden" aria-label="Filter State"></select>
      <select id="daerahFilter" class="select filter-select hidden" aria-label="Filter Daerah"></select>
      <select id="paperFilter" class="select filter-select" aria-label="Filter Paper">
        <option value="">All Papers</option>
      </select>
    </div>

    <div id="standingBar" class="standing-bar hidden">
      <div class="standing-left">
        <div class="avatar" id="meAvatar"></div>
        <div>
          <div style="font-weight:600; font-size:14px;" id="meName"></div>
          <div style="font-size:12.5px; color:var(--ink-2);" id="meSchool"></div>
        </div>
      </div>
      <div class="standing-stats">
        <div class="stat-cell">
          <div class="stat-val num" id="meRank">—</div>
          <div class="stat-lbl">Rank</div>
        </div>
        <div class="stat-cell">
          <div class="stat-val num" id="meScore">—</div>
          <div class="stat-lbl">Score</div>
        </div>
        <div class="stat-cell">
          <div class="stat-val num" id="meAcc">—</div>
          <div class="stat-lbl">Accuracy</div>
        </div>
      </div>
    </div>

    <div class="card table-card">
      <div class="table-header">
        <div>
          <div class="table-title" id="lbTitle">Loading rankings...</div>
          <div class="table-sub" id="lbSub"></div>
        </div>
        <span class="badge badge-muted num" id="lbCount">0 students</span>
      </div>
      <div id="lbBody">
        <div class="empty-state">Loading leaderboard...</div>
      </div>
    </div>
  </main>

<script>
(function() {
  const tgApp = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tgApp) { try { tgApp.ready(); tgApp.expand(); } catch {} }

  const params = new URLSearchParams(window.location.search);
  const authTok = {
    u: params.get("u") || "",
    exp: params.get("exp") || "",
    sig: params.get("sig") || "",
  };

  let curScope = params.get("scope") || (authTok.u ? "school" : "state");
  let curSubj = params.get("subject") || "all";
  let curPaper = params.get("paper") || "";
  let curState = params.get("state") || "";
  let curDaerah = params.get("daerah") || "";
  let allPapers = [];

  const $ = (id) => document.getElementById(id);

  function qsAuth() {
    if (!authTok.u || !authTok.exp || !authTok.sig) return "";
    return "u=" + encodeURIComponent(authTok.u) + "&exp=" + encodeURIComponent(authTok.exp) + "&sig=" + encodeURIComponent(authTok.sig);
  }

  function syncNav() {
    const q = qsAuth();
    if (!q) return;
    $("navSetup").href = "/setup?" + q;
    $("navLeaderboard").href = "/leaderboard?" + q;
    $("navReview").href = "/review?" + q;
  }

  function avatarEl(url, initials) {
    const wrap = document.createElement("div");
    wrap.className = "avatar";
    if (url) {
      const img = document.createElement("img");
      img.src = url;
      img.referrerPolicy = "no-referrer";
      img.alt = "";
      img.onerror = () => { wrap.textContent = initials || "S"; };
      wrap.appendChild(img);
    } else {
      wrap.textContent = initials || "S";
    }
    return wrap;
  }

  function syncControls() {
    document.querySelectorAll(".scope-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.scope === curScope);
    });
    document.querySelectorAll("#subjectPills .pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.subj === curSubj && !curPaper);
    });
    $("stateFilter").classList.toggle("hidden", curScope !== "state" && curScope !== "daerah");
    $("daerahFilter").classList.toggle("hidden", curScope !== "daerah");
  }

  function renderPaperSelect() {
    const sel = $("paperFilter");
    const filtered = curSubj === "all" ? allPapers : allPapers.filter((p) => p.subject === curSubj);
    sel.innerHTML = '<option value="">All Papers</option>';
    for (const p of filtered) {
      const opt = document.createElement("option");
      opt.value = String(p.id);
      opt.textContent = p.subject + " " + p.year + " — " + p.state;
      sel.appendChild(opt);
    }
    sel.value = curPaper;
  }

  async function loadLeaderboard() {
    syncControls();
    const q = new URLSearchParams();
    if (authTok.u) { q.set("u", authTok.u); q.set("exp", authTok.exp); q.set("sig", authTok.sig); }
    q.set("scope", curScope);
    q.set("subject", curSubj);
    if (curPaper) q.set("paper", curPaper);
    if (curState && (curScope === "state" || curScope === "daerah")) q.set("state", curState);
    if (curDaerah && curScope === "daerah") q.set("daerah", curDaerah);

    const res = await fetch("/api/leaderboard?" + q.toString());
    const data = await res.json();

    allPapers = data.papers || [];
    renderPaperSelect();

    // Populate state & daerah filters
    const stSel = $("stateFilter");
    stSel.innerHTML = "";
    for (const st of data.available_states || []) {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st;
      stSel.appendChild(opt);
    }
    if (data.state && (data.available_states || []).includes(data.state)) {
      curState = data.state;
      stSel.value = data.state;
    }

    const dSel = $("daerahFilter");
    dSel.innerHTML = "";
    for (const d of data.available_daerahs || []) {
      const opt = document.createElement("option");
      opt.value = d;
      opt.textContent = d;
      dSel.appendChild(opt);
    }
    if (data.daerah && (data.available_daerahs || []).includes(data.daerah)) {
      curDaerah = data.daerah;
      dSel.value = data.daerah;
    }

    // Header
    const scopeNames = { school: "School Leaderboard", daerah: "Daerah Leaderboard", state: "State Leaderboard", all: "National Leaderboard" };
    $("lbTitle").textContent = (scopeNames[data.scope] || "Leaderboard") + " — " + (data.filter_label || "");
    $("lbSub").textContent = data.paper
      ? data.paper.subject + " " + data.paper.year + " (" + data.paper.state + ")"
      : "Subject: " + (data.subject === "all" ? "All Subjects" : data.subject);
    $("lbCount").textContent = (data.total_players || 0) + (data.total_players === 1 ? " student" : " students");

    // Viewer standing bar
    if (data.viewer) {
      $("standingBar").classList.remove("hidden");
      $("meAvatar").replaceWith(Object.assign(avatarEl(data.viewer.avatar_url, data.viewer.initials), { id: "meAvatar" }));
      $("meName").textContent = data.viewer.masked_name + " (You)";
      $("meSchool").textContent = data.viewer.school_name
        ? data.viewer.school_name + " · " + data.viewer.daerah + ", " + data.viewer.state
        : "Profile incomplete";
      if (data.me) {
        $("meRank").textContent = "#" + data.me.rank + " / " + data.total_players;
        $("meScore").textContent = data.me.total_score + "/" + data.me.total_possible;
        $("meAcc").textContent = data.me.accuracy + "%";
      } else {
        $("meRank").textContent = "Unranked";
        $("meScore").textContent = "—";
        $("meAcc").textContent = "—";
      }
    } else {
      $("standingBar").classList.add("hidden");
    }

    // Table body
    const body = $("lbBody");
    body.innerHTML = "";
    if (data.empty_reason) {
      body.innerHTML = '<div class="empty-state"></div>';
      body.firstChild.textContent = data.empty_reason;
      return;
    }
    if (!data.entries || !data.entries.length) {
      body.innerHTML = '<div class="empty-state">No completed papers recorded in this ranking yet. Finish a Paper 1 quiz in Telegram to appear here.</div>';
      return;
    }

    const table = document.createElement("table");
    table.className = "lb-table";
    table.innerHTML = '<thead><tr><th style="width:52px;">Rank</th><th>Student</th><th class="hide-sm" style="text-align:right;">Papers</th><th style="text-align:right;">Accuracy</th><th style="text-align:right;">Score</th></tr></thead><tbody></tbody>';
    const tbody = table.querySelector("tbody");

    for (const e of data.entries) {
      const tr = document.createElement("tr");
      if (e.is_me) tr.classList.add("is-me");
      if (e.rank <= 3) tr.classList.add("rank-" + e.rank);

      const tdRank = document.createElement("td");
      tdRank.className = "rank-num num";
      tdRank.textContent = String(e.rank);

      const tdStudent = document.createElement("td");
      const cell = document.createElement("div");
      cell.className = "student-cell";
      cell.appendChild(avatarEl(e.avatar_url, e.initials));
      const info = document.createElement("div");
      const nm = document.createElement("div");
      nm.className = "student-name";
      nm.textContent = e.name + (e.is_me ? " (You)" : "");
      const sub = document.createElement("div");
      sub.className = "student-school";
      sub.textContent = curScope === "school"
        ? (e.daerah ? e.daerah + ", " + e.state : "")
        : (e.school_name + (curScope === "state" || curScope === "all" ? " · " + e.daerah : ""));
      info.appendChild(nm);
      if (sub.textContent) info.appendChild(sub);
      cell.appendChild(info);
      tdStudent.appendChild(cell);

      const tdPapers = document.createElement("td");
      tdPapers.className = "acc-col num hide-sm";
      tdPapers.textContent = String(e.papers_done);

      const tdAcc = document.createElement("td");
      tdAcc.className = "acc-col num";
      tdAcc.textContent = e.accuracy + "%";

      const tdScore = document.createElement("td");
      tdScore.className = "score-col num";
      tdScore.textContent = e.total_score + "/" + e.total_possible;

      tr.append(tdRank, tdStudent, tdPapers, tdAcc, tdScore);
      tbody.appendChild(tr);
    }
    body.appendChild(table);
  }

  document.querySelectorAll(".scope-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      curScope = btn.dataset.scope;
      loadLeaderboard();
    });
  });

  document.querySelectorAll("#subjectPills .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      curSubj = btn.dataset.subj;
      curPaper = "";
      loadLeaderboard();
    });
  });

  $("stateFilter").addEventListener("change", (e) => {
    curState = e.target.value;
    curDaerah = "";
    loadLeaderboard();
  });

  $("daerahFilter").addEventListener("change", (e) => {
    curDaerah = e.target.value;
    loadLeaderboard();
  });

  $("paperFilter").addEventListener("change", (e) => {
    curPaper = e.target.value;
    loadLeaderboard();
  });

  syncNav();
  loadLeaderboard();
})();
</script>
</body>
</html>`;
}

function renderReviewAppHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Mistake Review — SPM Booster</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  ${EDITORIAL_CSS}
  .stats-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
  .stat-card { padding: 16px 18px; }
  .stat-k { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); font-weight: 600; }
  .stat-v { font-size: 24px; font-weight: 700; color: var(--ink); margin-top: 4px; }

  .paper-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 12px; }
  .paper-item { cursor: pointer; transition: border-color 0.12s; display: flex; flex-direction: column; gap: 10px; }
  .paper-item:hover { border-color: var(--navy); }
  .paper-item-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .paper-item-title { font-family: var(--serif); font-size: 17px; font-weight: 600; color: var(--ink); margin: 0; }
  .paper-meta { font-size: 12.5px; color: var(--ink-2); display: flex; gap: 12px; flex-wrap: wrap; }

  .toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; margin-bottom: 18px; }
  .pill-group { display: flex; flex-wrap: wrap; gap: 6px; }
  .pill {
    border: 1px solid var(--border-strong); background: var(--surface); color: var(--ink-2);
    font-family: var(--sans); font-size: 12.5px; font-weight: 500;
    padding: 6px 12px; border-radius: 999px; cursor: pointer;
  }
  .pill.active { background: var(--navy); border-color: var(--navy); color: #FFFFFF; }

  .q-card { margin-bottom: 14px; }
  .q-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
  .q-num { font-weight: 700; font-size: 14px; color: var(--ink); }
  .q-img {
    width: 100%; max-height: 520px; object-fit: contain;
    border: 1px solid var(--border); border-radius: 6px;
    background: #FFFFFF; cursor: zoom-in; display: block; margin-bottom: 12px;
  }
  .ans-row { display: flex; flex-wrap: wrap; gap: 16px; font-size: 13.5px; color: var(--ink-2); }
  .q-exp { margin-top: 10px; padding: 10px 12px; background: var(--surface-subtle); border-radius: 6px; font-size: 13px; color: var(--ink-2); }

  .lightbox {
    position: fixed; inset: 0; z-index: 90; background: rgba(20, 20, 19, 0.86);
    display: flex; align-items: center; justify-content: center; padding: 20px; cursor: zoom-out;
  }
  .lightbox img { max-width: 96vw; max-height: 92vh; border-radius: 6px; background: #FFFFFF; }
  .hidden { display: none !important; }
  @media (max-width: 600px) { .stats-row { grid-template-columns: 1fr; } }
</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/">
        <span class="brand-mark">S</span>
        <span>SPM Booster</span>
      </a>
      <nav class="nav-links">
        <a class="nav-link" id="navSetup" href="/setup">Profile</a>
        <a class="nav-link" id="navLeaderboard" href="/leaderboard">Leaderboard</a>
        <a class="nav-link active" id="navReview" href="/review">Review</a>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <div id="errBox" class="notice notice-error hidden" style="margin-bottom:16px;"></div>

    <!-- LIST VIEW -->
    <div id="listView">
      <div class="page-header">
        <div class="eyebrow">Personal Answer Log</div>
        <h1 class="title" id="welcomeTitle">Mistake Review</h1>
        <p class="subtitle" id="welcomeSub">Inspect your past Paper 1 attempts, filter wrong answers, and review diagrams.</p>
      </div>

      <div class="stats-row">
        <div class="card stat-card"><div class="stat-k">Papers Attempted</div><div class="stat-v num" id="stPapers">—</div></div>
        <div class="card stat-card"><div class="stat-k">Questions Answered</div><div class="stat-v num" id="stAnswered">—</div></div>
        <div class="card stat-card"><div class="stat-k">Wrong to Review</div><div class="stat-v num" id="stWrong">—</div></div>
      </div>

      <div class="pill-group" id="subjFilters" style="margin-bottom:16px;">
        <button type="button" class="pill active" data-subj="all">All Subjects</button>
        <button type="button" class="pill" data-subj="Biology">Biology</button>
        <button type="button" class="pill" data-subj="Sejarah">Sejarah</button>
        <button type="button" class="pill" data-subj="Physics">Physics</button>
      </div>

      <div id="paperGrid" class="paper-grid"></div>
    </div>

    <!-- PAPER DETAIL VIEW -->
    <div id="detailView" class="hidden">
      <div class="toolbar">
        <button type="button" class="btn btn-sm" id="backBtn">&larr; All Papers</button>
        <div class="pill-group" id="qFilterGroup">
          <button type="button" class="pill active" data-qf="wrong">Wrong Only</button>
          <button type="button" class="pill" data-qf="all">All Questions</button>
          <button type="button" class="pill" data-qf="correct">Correct</button>
        </div>
      </div>

      <div class="page-header">
        <div class="eyebrow" id="detailSubj"></div>
        <h1 class="title" id="detailTitle"></h1>
        <p class="subtitle" id="detailMeta"></p>
      </div>

      <div id="qList"></div>
    </div>
  </main>

  <div id="lightbox" class="lightbox hidden"><img id="lightboxImg" alt="Question diagram"></div>

<script>
(function() {
  const tgApp = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tgApp) { try { tgApp.ready(); tgApp.expand(); } catch {} }

  const params = new URLSearchParams(window.location.search);
  const authTok = { u: params.get("u") || "", exp: params.get("exp") || "", sig: params.get("sig") || "" };
  const initPaper = params.get("paper") || "";
  const LETTERS = ["A", "B", "C", "D"];

  let papersData = [];
  let curSubj = "all";
  let curPaperData = null;
  let curQFilter = "wrong";

  const $ = (id) => document.getElementById(id);
  function qsAuth() {
    if (!authTok.u || !authTok.exp || !authTok.sig) return "";
    return "u=" + encodeURIComponent(authTok.u) + "&exp=" + encodeURIComponent(authTok.exp) + "&sig=" + encodeURIComponent(authTok.sig);
  }

  function syncNav() {
    const q = qsAuth();
    if (!q) return;
    $("navSetup").href = "/setup?" + q;
    $("navLeaderboard").href = "/leaderboard?" + q;
    $("navReview").href = "/review?" + q;
  }

  function renderPaperList() {
    const grid = $("paperGrid");
    grid.innerHTML = "";
    const filtered = curSubj === "all" ? papersData : papersData.filter((p) => p.subject === curSubj);
    if (!filtered.length) {
      grid.innerHTML = '<div class="card" style="grid-column:1/-1; text-align:center; color:var(--muted); padding:32px;">No attempted papers yet. Answer questions in your subject bot and they will appear here automatically.</div>';
      return;
    }
    for (const p of filtered) {
      const card = document.createElement("div");
      card.className = "card paper-item";
      const badgeCls = p.wrong_count > 0 ? "badge-red" : "badge-green";
      const badgeTxt = p.wrong_count > 0 ? (p.wrong_count + " wrong") : "All correct";
      card.innerHTML =
        '<div class="paper-item-head"><span class="badge badge-navy"></span><span class="badge ' + badgeCls + '"></span></div>' +
        '<h3 class="paper-item-title"></h3>' +
        '<div class="paper-meta num"></div>';
      card.querySelectorAll(".badge")[0].textContent = p.subject + " " + p.year;
      card.querySelectorAll(".badge")[1].textContent = badgeTxt;
      card.querySelector(".paper-item-title").textContent = p.state;
      card.querySelector(".paper-meta").textContent =
        "Answered: " + p.answered_count + "/" + p.total_questions +
        (p.best_score !== null ? " · Best: " + p.best_score + "/" + p.total_questions : "");
      card.addEventListener("click", () => openPaper(p.id));
      grid.appendChild(card);
    }
  }

  async function openPaper(paperId) {
    $("listView").classList.add("hidden");
    $("detailView").classList.remove("hidden");
    $("qList").innerHTML = '<div class="card" style="text-align:center; color:var(--muted);">Loading questions...</div>';

    const res = await fetch("/api/review/paper/" + paperId + "?" + qsAuth());
    const data = await res.json();
    if (!res.ok) {
      $("errBox").textContent = data.error || "Failed to load paper.";
      $("errBox").classList.remove("hidden");
      return;
    }
    curPaperData = data;
    $("detailSubj").textContent = data.paper.subject + " · " + data.paper.year;
    $("detailTitle").textContent = data.paper.state;
    $("detailMeta").textContent =
      "Answered " + data.paper.answered_count + "/" + data.paper.total_questions +
      " · Correct: " + data.paper.correct_count +
      " · Wrong: " + data.paper.wrong_count +
      (data.paper.best_score !== null ? " · Best: " + data.paper.best_score + "/" + data.paper.total_questions : "");

    curQFilter = data.paper.wrong_count > 0 ? "wrong" : "all";
    document.querySelectorAll("#qFilterGroup .pill").forEach((b) => b.classList.toggle("active", b.dataset.qf === curQFilter));
    renderQuestions();
  }

  function renderQuestions() {
    const listEl = $("qList");
    listEl.innerHTML = "";
    if (!curPaperData) return;
    const qs = (curPaperData.questions || []).filter((q) => {
      if (curQFilter === "wrong") return q.answered && !q.is_correct;
      if (curQFilter === "correct") return q.answered && q.is_correct;
      return true;
    });
    if (!qs.length) {
      listEl.innerHTML = '<div class="card" style="text-align:center; color:var(--muted); padding:28px;">No questions match this filter.</div>';
      return;
    }

    for (const q of qs) {
      const card = document.createElement("div");
      card.className = "card q-card";
      let badgeCls = "badge-muted", badgeTxt = "Not Answered";
      if (q.answered) {
        badgeCls = q.is_correct ? "badge-green" : "badge-red";
        badgeTxt = q.is_correct ? "Correct" : "Wrong";
      }

      const head = document.createElement("div");
      head.className = "q-head";
      head.innerHTML = '<span class="q-num num">Question ' + q.q_num + '</span><span class="badge ' + badgeCls + '">' + badgeTxt + '</span>';
      card.appendChild(head);

      const img = document.createElement("img");
      img.className = "q-img";
      img.loading = "lazy";
      img.alt = "Question " + q.q_num;
      img.src = "/api/img/" + curPaperData.paper.id + "/" + q.q_num + "?" + qsAuth();
      img.addEventListener("click", () => {
        $("lightboxImg").src = img.src;
        $("lightbox").classList.remove("hidden");
      });
      card.appendChild(img);

      const ansRow = document.createElement("div");
      ansRow.className = "ans-row";
      const chosenTxt = q.answered && q.chosen_option >= 0 ? LETTERS[q.chosen_option] : "—";
      const corrTxt = q.correct_option !== null && q.correct_option >= 0 ? LETTERS[q.correct_option] : "Hidden";
      ansRow.innerHTML = '<span>Your Answer: <strong>' + chosenTxt + '</strong></span><span>Correct Answer: <strong>' + corrTxt + '</strong></span>';
      card.appendChild(ansRow);

      if (q.explanation) {
        const exp = document.createElement("div");
        exp.className = "q-exp";
        exp.textContent = q.explanation;
        card.appendChild(exp);
      }
      listEl.appendChild(card);
    }
  }

  $("backBtn").addEventListener("click", () => {
    $("detailView").classList.add("hidden");
    $("listView").classList.remove("hidden");
  });

  document.querySelectorAll("#subjFilters .pill").forEach((b) => {
    b.addEventListener("click", () => {
      curSubj = b.dataset.subj;
      document.querySelectorAll("#subjFilters .pill").forEach((x) => x.classList.toggle("active", x === b));
      renderPaperList();
    });
  });

  document.querySelectorAll("#qFilterGroup .pill").forEach((b) => {
    b.addEventListener("click", () => {
      curQFilter = b.dataset.qf;
      document.querySelectorAll("#qFilterGroup .pill").forEach((x) => x.classList.toggle("active", x === b));
      renderQuestions();
    });
  });

  $("lightbox").addEventListener("click", () => $("lightbox").classList.add("hidden"));

  async function init() {
    syncNav();
    if (!authTok.u || !authTok.sig) {
      $("errBox").textContent = "Invalid or missing session link. Type /review in Telegram to open your review dashboard.";
      $("errBox").classList.remove("hidden");
      return;
    }
    const res = await fetch("/api/review?" + qsAuth());
    const data = await res.json();
    if (!res.ok) {
      $("errBox").textContent = data.error || "Session expired. Type /review in Telegram for a fresh link.";
      $("errBox").classList.remove("hidden");
      return;
    }
    papersData = data.papers || [];
    $("welcomeTitle").textContent = data.user?.name ? "Mistake Review — " + data.user.name : "Mistake Review";
    const totalAns = papersData.reduce((a, p) => a + (p.answered_count || 0), 0);
    const totalWrong = papersData.reduce((a, p) => a + (p.wrong_count || 0), 0);
    $("stPapers").textContent = String(papersData.length);
    $("stAnswered").textContent = String(totalAns);
    $("stWrong").textContent = String(totalWrong);
    renderPaperList();

    if (initPaper && /^\\d+$/.test(initPaper)) {
      openPaper(parseInt(initPaper, 10));
    }
  }

  init();
})();
</script>
</body>
</html>`;
}