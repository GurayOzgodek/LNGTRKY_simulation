#!/usr/bin/env python3
import json
import os
from collections import Counter, defaultdict

ALPHABET = "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ"
VOWELS = set("AEIİOÖUÜ")

# Purge list of archaic, obscure, specialist, or inappropriate words from daily corpus
OBSCURE_TO_PURGE = {
    'ACIGÖL', 'ANÇÜEZ', 'APRİL', 'ABUK', 'ADEM', 'AKİL', 'BORUK', 'AZOİK', 'BEDİİ', 'BABAİ',
    'BATIL', 'PENİ', 'KAÇI', 'MEMURE', 'MAKTUL', 'JELOZ', 'JÜPON', 'JAKAR', 'JARSE', 'JİKLE',
    'AGUŞ', 'AGRAF', 'ALTES', 'AMPİR', 'APLİKE', 'APOLET', 'AHAR', 'AHZEZ', 'AKİS', 'AKİT',
    'AKLEŞME', 'AKSAN', 'AKŞIN', 'ALİZE', 'ALKİL', 'ALLAME', 'ALMANAK', 'ALPIN', 'AMBİYANS',
    'AMNEZİ', 'AMORAL', 'AMORF', 'AMUD', 'ANAÇ', 'ANANE', 'ANANEVİ', 'ANAKRONİK', 'ASRİ',
    'AŞİYAN', 'AVDET', 'AYİT', 'BÂKİ', 'BÂRİ', 'BÂTIN', 'BEYYİNE', 'BİGANE', 'BİTAP', 'BİYEL',
    'CÜRÜM', 'ÇERAĞ', 'DİDAR', 'EBEDİ', 'EBRU', 'ECNEBİ', 'EMVAL', 'ENCÜMEN', 'ENFİYE', 'ERZİN',
    'ESHAM', 'ESKİT', 'ESRİK', 'EŞKİYALIK', 'EŞLEK', 'EVSAF', 'FARAZA', 'FARİZA', 'FASILA',
    'FECAAT', 'FECİR', 'FERAĞ', 'FERDA', 'FESİH', 'FEYİZ', 'FIRKAT', 'FITRAT', 'GAİP', 'GAYYA',
    'GAYZ', 'GUBAR', 'GULAM', 'HAMRA', 'HANİF', 'HARİR', 'HASBI', 'HASEP', 'HASİR', 'HASLET',
    'HAŞİR', 'HAŞV', 'HÂVİ', 'HAYFA', 'HAYME', 'HAYSI', 'HAZIK', 'HAZIN', 'HEBA', 'HELİK',
    'HEPA', 'HERCAİ', 'HERZE', 'HEYLA', 'HİCRAN', 'HİCİV', 'HİDİV', 'HİKEMİ', 'HİLAF', 'HİLYE',
    'HİTAM', 'HODAN', 'HODBİN', 'HORAN', 'HOTTO', 'HUBAT', 'HUBBU', 'HUBUS', 'HULUL', 'HULUS',
    'HUMAR', 'HUMMA', 'HURUF', 'HURUÇ', 'HUSUF', 'HUSUL', 'HUSYE', 'HUŞUT', 'HUTUT', 'HÜBÜB',
    'HÜCCET', 'HÜKÜMİ', 'HÜSÜN', 'İSTİSNAİ', 'İZAHA', 'İZALE', 'İZZET', 'KADİD', 'KAHİR',
    'KÂHİN', 'KAİDE', 'KALEMİ', 'KAMER', 'KÂRİ', 'KATRE', 'KAVİL', 'KÂZİP', 'KEFİL', 'KEFNE',
    'KELAM', 'KEMAL', 'KENAN', 'KİRAM', 'LÂTİF', 'LİKİT', 'LİSAN', 'LÜGAT', 'MAAİLE', 'MAFEŞ',
    'MAHFE', 'MAHFİ', 'MAHUR', 'MAHUT', 'MAHİY', 'MAHZİ', 'MAKBU', 'MAKSUT', 'MALLA', 'MANEN',
    'MASUN', 'MATUF', 'MEBUS', 'MECAL', 'MECMU', 'MECRA', 'MECUS', 'MEDET', 'MEDİH', 'MEDİNE',
    'MEFTU', 'MEKÂN', 'MELÂL', 'MELİK', 'MELUL', 'MELUN', 'MEMAT', 'MEMNU', 'MENŞE', 'MERAM',
    'MERCİ', 'MERET', 'MERİÇ', 'MERİT', 'MESEL', 'MESİRE', 'MESKÛ', 'MESLE', 'MESMU', 'MESNE',
    'MEŞBU', 'MEŞEİ', 'MEŞEL', 'MEŞRU', 'MEŞUM', 'METAN', 'METEŞ', 'MEVDU', 'MEVFU', 'MEVKİ',
    'MEVLA', 'MEVLE', 'MEVLU', 'MEVRU', 'MEVZU', 'MEYİL', 'MEZAT', 'MEZBUR', 'MEZKUR', 'MEZRA',
    'MEZRU', 'MIFRA', 'MİÇİT', 'MİĞFE', 'MİHRİ', 'MİHNE', 'MİHRA', 'MİKAP', 'MİLEL', 'MİNAK',
    'MİNER', 'MİNET', 'MİNİM', 'MİNİR', 'MİRAC', 'MİRAT', 'MİRZA', 'MİSAK', 'MİSAL', 'MİSİL',
    'MİSVÂ', 'MİZAN', 'MUCİP', 'MUGAL', 'MUHAL', 'MUHAT', 'MUHİL', 'MUHTA', 'MUKAT', 'MUKAV',
    'MUKİM', 'MUMYA', 'MUNIS', 'MURAT', 'MUSEV', 'MUTAF', 'MUTAT', 'MUTÇU', 'MUVAF', 'MUVAZ',
    'MÜBAD', 'MÜBAH', 'MÜBAY', 'MÜBTE', 'MÜCÂV', 'MÜCRA', 'MÜDÂV', 'MÜDEB', 'MÜDİR', 'MÜDRE',
    'MÜDRİ', 'MÜEBB', 'MÜEZZ', 'MÜFİT', 'MÜFRE', 'MÜFTE', 'MÜHLİ', 'MÜHRE', 'MÜKAF', 'MÜKEM',
    'MÜLEV', 'MÜLGA', 'MÜLKİ', 'MÜLTE', 'MÜMTA', 'MÜNAF', 'MÜNAS', 'MÜNCİ', 'MÜNİR', 'MÜNŞİ',
    'MÜNTE', 'MÜNZE', 'MÜPHE', 'MÜRÂİ', 'MÜRDE', 'MÜRET', 'MÜRİT', 'MÜRUR', 'MÜSAV', 'MÜSEL',
    'MÜSEM', 'MÜSİR', 'MÜSLİ', 'MÜSNA', 'MÜSPİ', 'MÜSTE', 'MÜSÜN', 'MÜŞAV', 'MÜŞFİ', 'MÜŞKİ',
    'MÜŞTE', 'MÜTÂL', 'MÜTEB', 'MÜTEC', 'MÜTED', 'MÜTEF', 'MÜTEH', 'MÜTEK', 'MÜTEM', 'MÜTEN',
    'MÜTER', 'MÜTES', 'MÜTEŞ', 'MÜTEV', 'MÜTEY', 'MÜTTE', 'MÜVEK', 'MÜVER', 'MÜVES', 'MÜVEY',
    'MÜVEZ', 'MÜYÂS', 'MÜYESS', 'MÜZÂY', 'MÜZEC', 'MÜZEY', 'MÜZİR', 'MÜZMİ', 'MÜZRE'
}

def normalize_tr(text: str) -> str:
    text = text.strip()
    hat_map = {'â': 'a', 'Â': 'A', 'î': 'i', 'Î': 'İ', 'û': 'u', 'Û': 'U'}
    for k, v in hat_map.items():
        text = text.replace(k, v)
    tr_upper = {'i': 'İ', 'ı': 'I', 'ğ': 'Ğ', 'ü': 'Ü', 'ş': 'Ş', 'ö': 'Ö', 'ç': 'Ç'}
    res = []
    for ch in text:
        res.append(tr_upper.get(ch, ch.upper()))
    return "".join(res)

def is_clean_turkish_word(norm: str) -> bool:
    valid_set = set(ALPHABET)
    return len(norm) >= 4 and len(norm) <= 10 and all(ch in valid_set for ch in norm)

def extract_vowel_info(word: str) -> dict:
    v_list = [c for c in word if c in VOWELS]
    has_adj = any(word[i] in VOWELS and word[i + 1] in VOWELS for i in range(len(word) - 1))
    return {
        "word": word,
        "vowelCount": len(v_list),
        "uniqueVowelCount": len(set(v_list)),
        "vowels": v_list,
        "hasAdjacentVowels": has_adj
    }

def main():
    print("Loading dictionary and daily corpus...")
    
    # 1. Load full TDK dictionary for validation
    all_tdk_by_len = defaultdict(set)
    if os.path.exists("TDK_Sözlük_Kelime_Listesi.txt"):
        with open("TDK_Sözlük_Kelime_Listesi.txt", "r", encoding="utf-8") as f:
            for line in f:
                raw = line.strip()
                if not raw or " " in raw or "-" in raw or "/" in raw:
                    continue
                norm = normalize_tr(raw)
                if is_clean_turkish_word(norm):
                    all_tdk_by_len[len(norm)].add(norm)

    # 2. Load and clean daily corpus
    daily_words_by_len = defaultdict(list)
    clean_corpus_lines = []
    seen_in_corpus = set()
    
    if os.path.exists("TDK_Gunluk_Corpus.txt"):
        with open("TDK_Gunluk_Corpus.txt", "r", encoding="utf-8") as f:
            for line in f:
                raw = line.strip()
                if not raw or " " in raw or "-" in raw or "/" in raw:
                    continue
                norm = normalize_tr(raw)
                if norm in OBSCURE_TO_PURGE:
                    continue
                if is_clean_turkish_word(norm) and norm not in seen_in_corpus:
                    seen_in_corpus.add(norm)
                    daily_words_by_len[len(norm)].append(norm)
                    clean_corpus_lines.append(norm)
                    all_tdk_by_len[len(norm)].add(norm)

    # Re-write cleaned TDK_Gunluk_Corpus.txt
    clean_corpus_lines.sort()
    with open("TDK_Gunluk_Corpus.txt", "w", encoding="utf-8") as f:
        for w in clean_corpus_lines:
            f.write(w + "\n")
    print(f"Cleaned TDK_Gunluk_Corpus.txt written with {len(clean_corpus_lines)} words.")

    # 3. Compute letter frequencies across daily words
    freq_by_len = {}
    for L in [4, 5, 6, 7]:
        f = Counter()
        for w in daily_words_by_len[L]:
            for ch in set(w):
                f[ch] += 1
        freq_by_len[L] = f

    # 4. Generate Opener Matrix for 4, 5, 6, 7 letters STRICTLY from daily_words
    opener_matrix = {}
    vowel_matrix = {}

    for L in [4, 5, 6, 7]:
        L_str = str(L)
        opener_matrix[L_str] = {}
        vowel_matrix[L_str] = {}
        target = 3 * (L - 1)
        freq = freq_by_len[L]

        # Group words by starting letter
        by_first = defaultdict(list)
        for w in daily_words_by_len[L]:
            by_first[w[0]].append(w)

        for first_ch in ALPHABET:
            cands = by_first.get(first_ch, [])
            
            # --- Vowel Matrix computation (top 4 daily words with highest unique vowels) ---
            vowel_sorted = sorted(
                cands,
                key=lambda w: (
                    len(set(c for c in w if c in VOWELS)),
                    len([c for c in w if c in VOWELS]),
                    len(set(w)),
                    any(w[i] in VOWELS and w[i + 1] in VOWELS for i in range(len(w) - 1))
                ),
                reverse=True
            )[:4]
            vowel_matrix[L_str][first_ch] = [extract_vowel_info(w) for w in vowel_sorted]

            # --- Opener Matrix (3 non-overlapping daily words) ---
            if len(cands) < 3:
                words = cands
                union_chars = sorted(list(set("".join(w[1:] for w in words)) - {first_ch}))
                all_rem = [c for w in words for c in w[1:]]
                counts = Counter(all_rem)
                overlaps = [c for c, cnt in counts.items() if cnt > 1 or c == first_ch]
                opener_matrix[L_str][first_ch] = {
                    "words": words,
                    "unique_letters": len(union_chars),
                    "max_possible": target,
                    "letters_covered": union_chars,
                    "overlaps": overlaps,
                    "word_count": len(cands),
                    "score": round(len(union_chars) / float(target or 1), 2)
                }
                continue

            # Stratified candidate selection to ensure vowel diversity
            clean_cands = [w for w in cands if len(set(w)) == L and first_ch not in w[1:]]
            if len(clean_cands) < 3:
                clean_cands = cands

            by_vowel_pattern = defaultdict(list)
            for w in clean_cands:
                v_pat = tuple(sorted(set(c for c in w[1:] if c in VOWELS)))
                by_vowel_pattern[v_pat].append(w)

            pool = []
            for v_pat, v_words in by_vowel_pattern.items():
                v_words.sort(key=lambda w: sum(freq[c] for c in w[1:]), reverse=True)
                pool.extend(v_words[:5])

            if len(pool) < 3:
                pool = clean_cands[:30]

            best_triple = None
            best_key = None
            n = len(pool)

            for i in range(n):
                w1 = pool[i]
                r1 = set(w1[1:])
                v1 = r1 & VOWELS
                fs1 = sum(freq[c] for c in r1)
                for j in range(i + 1, n):
                    w2 = pool[j]
                    r2 = set(w2[1:])
                    v2 = r2 & VOWELS
                    fs2 = sum(freq[c] for c in r2)
                    v_ov12 = len(v1 & v2)
                    c_ov12 = len(r1 & r2)
                    v12 = v1 | v2
                    r12 = r1 | r2
                    for k in range(j + 1, n):
                        w3 = pool[k]
                        r3 = set(w3[1:])
                        v3 = r3 & VOWELS
                        fs3 = sum(freq[c] for c in r3)
                        v_ov = v_ov12 + len(v12 & v3)
                        c_ov = c_ov12 + len(r12 & r3)
                        u_cnt = len(r12 | r3)
                        tot_fs = fs1 + fs2 + fs3

                        # Prioritize:
                        # 1. Zero vowel overlap (-v_ov)
                        # 2. Maximum unique letters covered (u_cnt)
                        # 3. Minimum consonant overlap (-c_ov)
                        # 4. Maximum frequency of letters covered (tot_fs)
                        key = (-v_ov, u_cnt, -c_ov, tot_fs)
                        if best_key is None or key > best_key:
                            best_key = key
                            best_triple = [w1, w2, w3]

            chosen_words = best_triple or [pool[0], pool[1], pool[2]]
            union_chars = sorted(list(set("".join(w[1:] for w in chosen_words)) - {first_ch}))
            all_rem = [c for w in chosen_words for c in w[1:]]
            counts = Counter(all_rem)
            overlaps = [c for c, cnt in counts.items() if cnt > 1 or c == first_ch]

            opener_matrix[L_str][first_ch] = {
                "words": chosen_words,
                "unique_letters": len(union_chars),
                "max_possible": target,
                "letters_covered": union_chars,
                "overlaps": overlaps,
                "word_count": len(cands),
                "score": round(len(union_chars) / float(target), 2)
            }

    # 5. Build final json payload
    words_by_len_dict = {str(k): sorted(v) for k, v in daily_words_by_len.items()}
    all_tdk_by_len_dict = {str(k): sorted(list(v)) for k, v in all_tdk_by_len.items()}

    payload = {
        "wordsByLen": words_by_len_dict,
        "allTdkByLen": all_tdk_by_len_dict,
        "openerMatrix": opener_matrix,
        "vowelMatrix": vowel_matrix
    }

    out_path = os.path.join("public", "lingo_data.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print("Successfully generated public/lingo_data.json!")
    
    # Print sample diagnostics
    print("\nSample Opener Matrix for 5 letters:")
    for ch in ['A', 'B', 'K', 'S', 'T']:
        info = opener_matrix['5'][ch]
        print(f"Letter {ch}: {info['words']} | Unique: {info['unique_letters']}/{info['max_possible']} | Overlaps: {info['overlaps']}")

if __name__ == "__main__":
    main()
