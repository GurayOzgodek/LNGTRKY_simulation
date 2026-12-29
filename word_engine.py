import random
import os
from collections import Counter, defaultdict
from typing import List, Dict, Tuple, Set, Any

ALPHABET = "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ"
CHAR_TO_BIT = {ch: 1 << i for i, ch in enumerate(ALPHABET)}


class TurkishWordEngine:
    def __init__(self, filepath: str = "TDK_Sözlük_Kelime_Listesi.txt", corpus_path: str = "TDK_Gunluk_Corpus.txt"):
        self.filepath = filepath
        self.corpus_path = corpus_path
        self.words_by_len: Dict[int, Set[str]] = defaultdict(set)
        self.all_tdk_by_len: Dict[int, Set[str]] = defaultdict(set)
        self.words_by_len_and_first: Dict[Tuple[int, str], List[str]] = defaultdict(list)
        self.optimal_openers: Dict[Tuple[int, str], List[Tuple[str, float]]] = {}
        self.opener_details: Dict[Tuple[int, str], Dict[str, Any]] = {}

        self.load_dictionary()
        self.compute_statistical_openers()

    @staticmethod
    def normalize_tr(text: str) -> str:
        text = text.strip()
        hat_map = {'â': 'a', 'Â': 'A', 'î': 'i', 'Î': 'İ', 'û': 'u', 'Û': 'U'}
        for k, v in hat_map.items():
            text = text.replace(k, v)
        tr_upper_map = {
            'i': 'İ', 'ı': 'I', 'ğ': 'Ğ', 'ü': 'Ü',
            'ş': 'Ş', 'ö': 'Ö', 'ç': 'Ç'
        }
        result = []
        for ch in text:
            if ch in tr_upper_map:
                result.append(tr_upper_map[ch])
            else:
                result.append(ch.upper())
        return "".join(result)

    SAFE_WHITELIST = {
        "SEKSEN", "SEKSENER", "SEKSENİNCİ", "SEKSENLİK", "PENİSİLİN", "ESRARENGİZ", "ESRARLI",
        "ŞARAPNEL", "BİRAZ", "BİRAZCIK", "BİRAZDAN", "BİRADER", "BİRARADA", "BİRARAYA",
        "GÖTÜRME", "GÖTÜRMEK", "GÖTÜRÜ", "GÖTÜRÜLMEK", "GÖTÜRÜŞ", "DÜDÜKLÜ", "KÖPEKBALIĞI",
        "AFYONKARAHİSAR", "NAZİK", "NAZİKÇE", "NAZİKLEŞME", "NAZİKLİK", "NAZİR", "NAZİRE",
        "SALYANGOZ", "DALLAMAK", "DALLANMA", "DALLANMAK"
    }

    BAD_PREFIXES = (
        # Cinsel içerikli / Erotik / Müstehcen
        "CİNSEL", "EROTİ", "SEKS", "PORNO", "ORGAZM", "FAHİŞ", "OROSP", "KAHPE", "KALTAK",
        "SÜRTÜK", "YOSMA", "AŞİFTE", "ŞILLIK", "PEZEV", "GAVAT", "DEYYUS", "KAVAT", "İBNE",
        "PUŞT", "LUTİ", "LÜTİ", "LEZBİ", "HOMOSEKS", "EŞCİNS", "BİSEKS", "TRANSS", "TRAVEST",
        "NÜDİ", "FETİŞ", "LİBİDO", "PENİS", "VAJİN", "VULVA", "KLİTOR", "SPERM", "TESTİS",
        "SKROT", "MEME", "GÖĞÜS", "GÖĞSÜ", "KALÇA", "POPO", "APUŞ", "UÇKUR", "BÜZÜK", "DÜBÜR",
        "MAKAT", "ANÜS", "REKTUM", "SÜTYEN", "KÜLOT", "JARTİYER", "TANGA", "BİKİNİ", "ŞEHVET",
        "ŞEHEV", "FUHUŞ", "FUHŞ", "ZİNA", "METRES", "OYNAŞ", "ZAMPARA", "HOVARDA", "ÇAPKIN",
        "KERHANE", "GENELEV", "PREZERV", "VİBRAT", "ENSEST", "TECAVÜZ", "TACİZ", "İĞFAL",
        "HADIM", "BEKARET", "BAKİR", "GERDEK", "SÜBYAN", "PEDOF", "ZOOFİL", "NEKROF", "ÖPÜŞ",
        "SEVİŞ", "ÇİFTLEŞ", "KOKLAŞ", "ÇIPLAK", "ÜRYAN", "AZGIN", "SAPKIN", "SAPIK", "SADİST",
        "SADİZM", "MAZOŞ", "FLÖRT", "GEYŞA", "ESKORT", "STRİPTİZ", "MÜSTEHCEN", "MASTÜRB",
        # Argo / Küfür / Hakaret / Kaba ve İğrenç İfadeler
        "SİKM", "SİKİ", "SİKÜ", "SİKT", "SOKUŞ", "YARAK", "YARRAK", "TAŞAK", "TAŞŞAK",
        "AMCIK", "AMCIĞ", "GÖTÜ", "GÖTE", "GÖTL", "GÖTÇ", "BOMBOK", "BOKL", "BOKT", "BOKU",
        "SIÇM", "SIÇI", "SIÇA", "İŞEM", "İŞEY", "OSUR", "YELLEN", "GEĞİR", "KUSM", "KUSUK",
        "SÜMÜK", "SÜMÜĞ", "BALGAM", "TÜKÜR", "SALYA", "İRİNL", "CERAHAT", "SİDİK", "SİDİĞ",
        "İDRAR", "DIŞKI", "İSHAL", "KABIZ", "BASUR", "HEMORO", "FİSTÜL", "FRENGİ", "BELSOĞUK",
        "UYUZ", "KÜRTAJ", "ULAN", "SÖVÜŞ", "SÖVM", "SÖVGÜ", "KÜFÜR", "KÜFRET", "HAKARET",
        "YAVŞA", "YALAKA", "ŞEREFSİZ", "NAMUSSUZ", "AHLAKSIZ", "EDEPSİZ", "ARSIZ", "YÜZSÜZ",
        "HAYSİYETSİZ", "ALÇAK", "KALLEŞ", "KANCIK", "PİSLİK", "PİSLİĞ", "REZİL", "KEPAZE",
        "ANGUT", "APTAL", "SALAK", "GERZEK", "AHMAK", "BUDALA", "EMBESİL", "İDİYOT", "MANYAK",
        "PSİKOPAT", "DANGAL", "DENYO", "LAVUK", "HERİF", "VELET", "VELED", "PİÇ", "ZÜPPE",
        "ZÜĞÜRT", "ZULA", "BELEŞ", "KOPUK", "SERSERİ", "ZİBİDİ", "MAGANDA", "KIRO", "KEKO",
        "ÇOMAR", "ZONTA", "ÖKÜZ", "EŞEK", "EŞEĞ", "DOMUZ", "KÖPEK", "KÖPEĞ", "KATIR", "HIYAR",
        "DÜDÜK", "KERİZ", "ENAYİ", "EBLEH", "ANDAVAL", "HIRT", "SAKAT", "ÖZÜRLÜ", "LANET",
        "HIRSIZ", "RÜŞVET", "SAHTEKAR", "ÜÇKAĞIT", "DÜZENBAZ", "ŞARLATAN", "MÜNAFIK", "KAFİR",
        "YOBAZ", "FAŞİST", "FAŞİZM",
        # Televizyonda Söylenilmeyecek Maddeler (Uyuşturucu / İçki / Kumar / Pavyon)
        "EROİN", "KOKAİN", "ESRAR", "MORFİN", "AFYON", "HAŞHAŞ", "BONZAİ", "EKSTAZ", "NARKOTİ",
        "UYUŞTURUCU", "MÜPTELA", "ALKOL", "İÇKİ", "BİRA", "RAKI", "ŞARAP", "VOTKA", "VİSKİ",
        "LİKÖR", "KONYAK", "TEKİLA", "VERMUT", "ŞAMPAN", "FONDİP", "MEYHANE", "PAVYON",
        "GAZİNO", "SARHOŞ", "AYYAŞ", "AKŞAMCI", "ÇAKIRKEY", "KUMAR", "BAHİS", "RULET", "POKER",
        "TOMBALA", "GANYAN", "SİGARA", "TÜTÜN", "PURO", "PİPO", "NARGİLE", "NİKOTİN", "İZMARİT",
        # Şiddet / Vahşet / Ceset / İntihar
        "CESET", "CESED", "MORG", "OTOPSİ", "KADAVRA", "İNTİHAR", "CİNAYET", "KATİL", "KATLİAM",
        "İDAM", "CELLAT", "İŞKENCE", "LİNÇ", "TERÖR", "SUİKAST", "BOMBA", "DÖVÜŞ"
    )

    EXACT_BAD_WORDS = {
        "AM", "AMC", "GÖT", "SİK", "BOK", "ÇİŞ", "KAKA", "MENİ", "KIÇ", "MEME", "POPO", "PİÇ",
        "GEY", "GAY", "TRANS", "OĞLAN", "RAHİM", "AZGIN", "SAPIK", "SAPKIN", "FLÖRT", "ZİNA",
        "FUHUŞ", "METRES", "KAHPE", "KALTAK", "YOSMA", "ŞILLIK", "SÜRTÜK", "OROSPU", "FAHİŞE",
        "İBNE", "PUŞT", "GAVAT", "KAVAT", "DEYYUS", "ULAN", "LAN", "HERİF", "LAVUK", "DENYO",
        "ZULA", "BELEŞ", "KERİZ", "ENAYİ", "APTAL", "SALAK", "GERZEK", "AHMAK", "BUDALA",
        "MANYAK", "SERSERİ", "KOPUK", "ZÜPPE", "ÖKÜZ", "EŞEK", "DOMUZ", "KÖPEK", "KATIR",
        "HIYAR", "ANGUT", "EBLEH", "HIRT", "KEKO", "KIRO", "ÇOMAR", "ZONTA", "ANDAVAL",
        "DALLAMA", "YAVŞAK", "YALAKA", "ARSIZ", "YÜZSÜZ", "EDEPSİZ", "AHLAKSIZ", "NAMUSSUZ",
        "ŞEREFSİZ", "ALÇAK", "KALLEŞ", "KANCIK", "REZİL", "KEPAZE", "PİSLİK", "LANET", "KÜFÜR",
        "HAKARET", "SÖVGÜ", "EROİN", "KOKAİN", "ESRAR", "MORFİN", "AFYON", "HAŞHAŞ", "BONZAİ",
        "ALKOL", "İÇKİ", "BİRA", "RAKI", "ŞARAP", "VOTKA", "VİSKİ", "LİKÖR", "KONYAK",
        "TEKİLA", "VERMUT", "ROM", "FONDİP", "SARHOŞ", "AYYAŞ", "MEYHANE", "PAVYON", "GAZİNO",
        "KUMAR", "BAHİS", "POKER", "RULET", "TOMBALA", "GANYAN", "SİGARA", "TÜTÜN", "PURO",
        "PİPO", "NARGİLE", "NİKOTİN", "İZMARİT", "CESET", "MORG", "OTOPSİ", "KADAVRA", "LEŞ",
        "İNTİHAR", "CİNAYET", "KATİL", "İDAM", "CELLAT", "İŞKENCE", "LİNÇ", "TERÖR", "SUİKAST",
        "BOMBA", "KÜRTAJ", "FRENGİ", "UYUZ", "BASUR", "KABIZ", "İSHAL", "SİDİK", "İDRAR",
        "DIŞKI", "OSURUK", "KUSMUK", "SÜMÜK", "BALGAM", "SALYA", "TÜKÜRÜK", "İRİN", "SAKAT",
        "ÖZÜRLÜ", "VELET", "HIRSIZ", "RÜŞVET", "YOBAZ", "KAFİR", "MÜNAFIK", "DÖVÜŞME",
        "DÖVÜŞMEK", "DÖVÜŞ", "SÖVÜŞME", "ÖPÜŞME", "ÖPÜŞMEK", "SEVİŞME", "SEVİŞMEK", "BOŞALMA",
        "BOŞALMAK", "AZMAK", "AZMA", "KUDURMAK", "KUDUZ", "GEBERMEK", "GEBERME", "GEBERİK",
        "ZIKKIM", "CEHENNEM", "ABAZA", "ABAZAN", "CÜNÜP", "CENABET", "DANSÖZ", "KÖÇEK", "ÇENGİ",
        "CARİYE", "HAREM", "ODALIK", "KAPATMA", "HÖDÜK", "FETÜS", "AFERİST", "ÖTÜRMEK", "ZIRTLAK", "ZENDOST"
    }

    @classmethod
    def is_inappropriate_word(cls, norm: str) -> bool:
        if norm in cls.SAFE_WHITELIST:
            return False
        if norm in cls.EXACT_BAD_WORDS:
            return True
        if any(norm.startswith(p) for p in cls.BAD_PREFIXES):
            return True
        return False

    @staticmethod
    def is_valid_single_word(raw_line: str, normalized: str) -> bool:
        if " " in raw_line.strip() or "-" in raw_line or "/" in raw_line:
            return False
        valid_chars = set(ALPHABET)
        if not all(ch in valid_chars for ch in normalized):
            return False
        return not TurkishWordEngine.is_inappropriate_word(normalized)

    def load_dictionary(self):
        # 1. Tüm geçerli TDK kelimelerini tahmin doğrulaması için yükle
        if os.path.exists(self.filepath):
            with open(self.filepath, "r", encoding="utf-8") as f:
                for line in f:
                    raw = line.strip()
                    if not raw:
                        continue
                    norm = self.normalize_tr(raw)
                    length = len(norm)
                    if 4 <= length <= 10 and self.is_valid_single_word(raw, norm):
                        self.all_tdk_by_len[length].add(norm)

        # 2. Günlük yaygın Türkçe corpus dosyasını aktif oyun ve matris için yükle
        active_source = self.corpus_path if os.path.exists(self.corpus_path) else self.filepath
        if os.path.exists(active_source):
            with open(active_source, "r", encoding="utf-8") as f:
                for line in f:
                    raw = line.strip()
                    if not raw:
                        continue
                    norm = self.normalize_tr(raw)
                    length = len(norm)
                    if 4 <= length <= 10 and self.is_valid_single_word(raw, norm):
                        self.words_by_len[length].add(norm)
                        self.all_tdk_by_len[length].add(norm)

        for length, word_set in self.words_by_len.items():
            for w in sorted(word_set):
                self.words_by_len_and_first[(length, w[0])].append(w)

    def compute_statistical_openers(self):
        """
        Her (uzunluk, başlangıç_harfi) için birbiriyle örtüşmeyen (ayrık) harflerden oluşan,
        özellikle sesli harf çakışmalarını sıfırlayan ve toplam 3 kelimede en fazla yeni harf
        dağılımını sağlayan 3'lü kombinasyonu seçer.
        """
        vowels_set = set("AEIİOÖUÜ")
        vowel_mask = sum(CHAR_TO_BIT[c] for c in vowels_set)

        for length in [4, 5, 6, 7]:
            daily_set = self.words_by_len[length]
            tdk_set = self.all_tdk_by_len[length] | daily_set
            if not tdk_set:
                continue

            doc_freq = Counter()
            for w in daily_set:
                for ch in set(w):
                    doc_freq[ch] += 2
            for w in tdk_set:
                for ch in set(w):
                    doc_freq[ch] += 1

            target = 3 * (length - 1)

            for first_char in ALPHABET:
                daily_cands = self.words_by_len_and_first.get((length, first_char), [])
                tdk_cands = [w for w in tdk_set if w[0] == first_char]
                if not tdk_cands:
                    self.optimal_openers[(length, first_char)] = []
                    self.opener_details[(length, first_char)] = {
                        "words": [],
                        "unique_letters": 0,
                        "max_possible": target,
                        "letters_covered": [],
                        "overlaps": [],
                        "word_count": 0
                    }
                    continue

                scored = []
                for w in tdk_cands:
                    rem_set = set(w[1:]) - {first_char}
                    int_dup = length - len(set(w))
                    w_vowels = [c for c in w if c in vowels_set]
                    int_v_dup = len(w_vowels) - len(set(w_vowels))
                    mask = sum(CHAR_TO_BIT[c] for c in rem_set)
                    vmask = mask & vowel_mask
                    is_daily = 1 if w in daily_set else 0
                    f_sc = round(sum(doc_freq[c] for c in rem_set) / 10000.0, 6)
                    scored.append((w, len(rem_set), int_dup, int_v_dup, is_daily, f_sc, mask, vmask))

                by_mask = {}
                for item in scored:
                    key_m = item[6]
                    val_k = (item[4], -item[2], -item[3], item[1], item[5])
                    if key_m not in by_mask or val_k > by_mask[key_m][0]:
                        by_mask[key_m] = (val_k, item)

                pool = [
                    v[1]
                    for v in sorted(
                        by_mask.values(),
                        key=lambda x: (-x[1][2], -x[1][3], x[1][1], x[1][4], x[1][5]),
                        reverse=True
                    )
                ]
                clean_daily = [x for x in pool if x[2] == 0 and x[3] == 0 and x[4] == 1]
                clean_all = [x for x in pool if x[2] == 0 and x[3] == 0]

                best_triple = None
                best_key = None

                for s_pool, limit in [(clean_daily, 75), (clean_all, 85), (pool, 60)]:
                    if best_key and best_key[1] == target and best_key[2] == 0 and best_key[4] >= 2:
                        break
                    sp = s_pool[:limit]
                    n = len(sp)
                    for i in range(n):
                        w1, l1, id1, iv1, d1, f1, m1, vm1 = sp[i]
                        for j in range(i + 1, n):
                            w2, l2, id2, iv2, d2, f2, m2, vm2 = sp[j]
                            if best_key and best_key[1] == target and best_key[2] == 0:
                                if (m1 & m2) or (vm1 & vm2):
                                    continue
                            m12 = m1 | m2
                            vm12 = vm1 | vm2
                            v_ov12 = iv1 + iv2 + (vm1 & vm2).bit_count()
                            for k in range(j + 1, n):
                                w3, l3, id3, iv3, d3, f3, m3, vm3 = sp[k]
                                m123 = m12 | m3
                                u_cnt = m123.bit_count()
                                v_ov = v_ov12 + iv3 + (vm12 & vm3).bit_count()
                                tot_id = id1 + id2 + id3
                                comb_score = u_cnt * 2 - v_ov * 2 - tot_id * 2
                                t_key = (comb_score, u_cnt, -v_ov, -tot_id, d1 + d2 + d3, round(f1 + f2 + f3, 6))
                                if best_key is None or t_key > best_key:
                                    best_key = t_key
                                    best_triple = [(w1, f1), (w2, f2), (w3, f3)]

                if best_triple is not None:
                    chosen_pairs = best_triple
                else:
                    scored.sort(key=lambda x: (-x[2], -x[3], x[1], x[4], x[5]), reverse=True)
                    chosen_pairs = [(x[0], x[5]) for x in scored[:3]]

                chosen_words = [w for w, _ in chosen_pairs]
                for cw in chosen_words:
                    if cw not in self.words_by_len[length]:
                        self.words_by_len[length].add(cw)
                        self.words_by_len_and_first[(length, first_char)].append(cw)

                union_chars = sorted(list(set("".join(w[1:] for w in chosen_words)) - {first_char}))
                all_rem = [c for w in chosen_words for c in w[1:]]
                counts = Counter(all_rem)
                overlaps = [c for c, cnt in counts.items() if cnt > 1 or c == first_char]

                self.optimal_openers[(length, first_char)] = chosen_pairs
                self.opener_details[(length, first_char)] = {
                    "words": chosen_words,
                    "unique_letters": len(union_chars),
                    "max_possible": target,
                    "letters_covered": union_chars,
                    "overlaps": overlaps,
                    "word_count": len(self.words_by_len_and_first.get((length, first_char), daily_cands))
                }


    @staticmethod
    def evaluate_guess(secret: str, guess: str) -> List[str]:
        length = len(secret)
        result = ["gray"] * length
        secret_counts = Counter(secret)
        for i in range(length):
            if guess[i] == secret[i]:
                result[i] = "green"
                secret_counts[guess[i]] -= 1
        for i in range(length):
            if result[i] == "gray":
                ch = guess[i]
                if secret_counts[ch] > 0:
                    result[i] = "yellow"
                    secret_counts[ch] -= 1
        return result

    def filter_candidates(self, candidates: List[str], guess: str, feedback: List[str]) -> List[str]:
        return [w for w in candidates if self.evaluate_guess(w, guess) == feedback]

    def get_coach_advice(self, length: int, first_char: str, guess_history: List[Tuple[str, List[str]]]) -> Dict:
        candidates = list(self.words_by_len_and_first.get((length, first_char), []))
        for g_word, g_feedback in guess_history:
            if "red" not in g_feedback and "-" not in g_word and "!" not in g_word and len(g_word) == length:
                candidates = self.filter_candidates(candidates, g_word, g_feedback)

        top_openers = [w for w, _ in self.optimal_openers.get((length, first_char), [])[:3]]
        details = self.opener_details.get((length, first_char), {})

        vowels_set = set("AEIİOÖUÜ")
        all_first_words = list(self.words_by_len_and_first.get((length, first_char), []))
        vowel_ranked = sorted(
            all_first_words,
            key=lambda w: (
                sum(1 for c in w if c in vowels_set),
                len(set(c for c in w if c in vowels_set)),
                any(w[i] in vowels_set and w[i + 1] in vowels_set for i in range(len(w) - 1)),
                len(set(w))
            ),
            reverse=True
        )[:4]

        if not guess_history:
            top_recommendations = top_openers
        else:
            scored = [(w, len(set(w))) for w in candidates]
            scored.sort(key=lambda x: x[1], reverse=True)
            top_recommendations = [w for w, _ in scored[:4]]

        return {
            "remaining_count": len(candidates),
            "sample_candidates": candidates[:10],
            "optimal_suggestions": top_recommendations,
            "top_3_openers": top_openers,
            "vowel_openers": vowel_ranked,
            "opener_details": details
        }

    def pick_random_word(self, length: int, first_letter: str = "ALL") -> str:
        if first_letter and first_letter != "ALL":
            words = list(self.words_by_len_and_first.get((length, first_letter), []))
        else:
            words = list(self.words_by_len.get(length, []))
        if not words:
            words = list(self.words_by_len.get(length, ["KALEM"]))
        return random.choice(words)

    def is_in_dictionary(self, word: str) -> bool:
        norm = self.normalize_tr(word)
        return norm in self.all_tdk_by_len.get(len(norm), self.words_by_len.get(len(norm), set()))
