from __future__ import annotations

"""
Servicio OCR Especializado y Analizador Semántico (NER) para Títulos y Diplomas Universitarios.
Soporte universal: Títulos de la Universidad Santa María (USM), Universidades Nacionales y Extranjeras.
Manejo de fuentes góticas (Old English Text MT / Diploma) y tipografía serif.
"""

import io
import os
import re
import json
import zlib
import logging
from typing import Dict, Any, Optional

try:
    import cv2
except Exception:
    cv2 = None

try:
    import numpy as np
except Exception:
    np = None

try:
    import pytesseract
except Exception:
    pytesseract = None

try:
    from PIL import Image
except Exception:
    Image = None

try:
    import ollama
except ImportError:
    ollama = None

from vision_preprocessor import USMDocumentPreprocessor

# Configuración de Logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("USMOcrService")

# Configuración del motor Tesseract con datos locales (Español, Gótico Fraktur, Inglés)
LOCAL_TESSDATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tessdata")
if os.path.exists(LOCAL_TESSDATA):
    os.environ["TESSDATA_PREFIX"] = LOCAL_TESSDATA

TESSERACT_PATHS = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    r"C:\Users\MAURO\AppData\Local\Programs\Tesseract-OCR\tesseract.exe"
]
if pytesseract is not None:
    for p in TESSERACT_PATHS:
        if os.path.exists(p):
            pytesseract.pytesseract.tesseract_cmd = p
            break


class AcademicDegreeNER:
    """
    Extractor de Entidades Nombradas (NER) basado en reglas gramaticales y heurísticas semánticas
    para diplomas y títulos universitarios venezolanos e internacionales.
    """

    MESES = {
        'enero': '01', 'febrero': '02', 'marzo': '03', 'abril': '04', 'mayo': '05', 'junio': '06',
        'julio': '07', 'agosto': '08', 'septiembre': '09', 'setiembre': '09', 'octubre': '10',
        'noviembre': '11', 'diciembre': '12'
    }

    NUMS = {
        'un': 1, 'uno': 1, 'dos': 2, 'tres': 3, 'cuatro': 4, 'cinco': 5, 'seis': 6,
        'siete': 7, 'ocho': 8, 'nueve': 9, 'diez': 10, 'once': 11, 'doce': 12,
        'trece': 13, 'catorce': 14, 'quince': 15, 'dieciseis': 16, 'dieciséis': 16,
        'diecisiete': 17, 'dieciocho': 18, 'diecinueve': 19, 'veinte': 20,
        'veintiun': 21, 'veintiuno': 21, 'veintidos': 22, 'veintidós': 22, 'veintitres': 23, 'veintitrés': 23,
        'veinticuatro': 24, 'veinticinco': 25, 'veintiseis': 26, 'veintiséis': 26,
        'veintisiete': 27, 'veintiocho': 28, 'veintinueve': 29, 'treinta': 30, 'treinta y uno': 31,
        'cincuenta': 50, 'sesenta': 60, 'setenta': 70, 'ochenta': 80, 'noventa': 90
    }

    # ─── CATÁLOGO MAESTRO DE UNIVERSIDADES DE VENEZUELA (OFICIAL) ───────────────
    CATALOGO_UNIVERSIDADES = [
        {"nombre": "Universidad Católica Santa María La Antigua (USMA)", "siglas": "USMA", "keywords": ["santa maria la antigua", "santa maría la antigua", "usma"]},
        {"nombre": "Universidad Central de Venezuela (UCV)", "siglas": "UCV", "keywords": ["central de venezuela", "universidad central", "ucv"]},
        {"nombre": "Universidad Santa María (USM)", "siglas": "USM", "keywords": ["universidad santa maria", "universidad santa maría", "santa maria", "santa maría", "usm"]},
        {"nombre": "Universidad Católica Andrés Bello (UCAB)", "siglas": "UCAB", "keywords": ["catolica andres bello", "católica andrés bello", "ucab"]},
        {"nombre": "Universidad Simón Bolívar (USB)", "siglas": "USB", "keywords": ["simon bolivar", "simón bolívar", "usb"]},
        {"nombre": "Universidad de Carabobo (UC)", "siglas": "UC", "keywords": ["universidad de carabobo", "carabobo"]},
        {"nombre": "Universidad de Los Andes (ULA)", "siglas": "ULA", "keywords": ["universidad de los andes", "los andes", "ula"]},
        {"nombre": "Universidad del Zulia (LUZ)", "siglas": "LUZ", "keywords": ["universidad del zulia", "del zulia", "luz"]},
        {"nombre": "Universidad Metropolitana (UNIMET)", "siglas": "UNIMET", "keywords": ["universidad metropolitana", "metropolitana", "unimet"]},
        {"nombre": "Universidad Nacional Experimental Politécnica de la FANB (UNEFA)", "siglas": "UNEFA", "keywords": ["fuerza armada", "fanb", "unefa", "politecnica de la fuerza"]},
        {"nombre": "Universidad Nacional Experimental Simón Rodríguez (UNESR)", "siglas": "UNESR", "keywords": ["simon rodriguez", "simón rodríguez", "unesr"]},
        {"nombre": "Universidad Pedagógica Experimental Libertador (UPEL)", "siglas": "UPEL", "keywords": ["pedagogica experimental", "pedagógica experimental", "libertador", "upel"]},
        {"nombre": "Universidad Centroccidental Lisandro Alvarado (UCLA)", "siglas": "UCLA", "keywords": ["lisandro alvarado", "centroccidental", "ucla"]},
        {"nombre": "Universidad Dr. Rafael Belloso Chacín (URBE)", "siglas": "URBE", "keywords": ["belloso chacin", "belloso chacín", "urbe"]},
        {"nombre": "Universidad José Antonio Páez (UJAP)", "siglas": "UJAP", "keywords": ["jose antonio paez", "josé antonio páez", "ujap"]},
        {"nombre": "Universidad Alejandro de Humboldt (UAH)", "siglas": "UAH", "keywords": ["alejandro de humboldt", "uah"]},
        {"nombre": "Universidad Monteávila (UMA)", "siglas": "UMA", "keywords": ["monteavila", "monteávila", "uma"]},
        {"nombre": "Universidad Bicentenaria de Aragua (UBA)", "siglas": "UBA", "keywords": ["bicentenaria de aragua", "uba"]},
        {"nombre": "Universidad Rafael Urdaneta (URU)", "siglas": "URU", "keywords": ["rafael urdaneta", "uru"]},
        {"nombre": "Universidad Yacambú (UNY)", "siglas": "UNY", "keywords": ["yacambu", "yacambú", "uny"]},
        {"nombre": "Universidad Nacional Experimental de Guayana (UNEG)", "siglas": "UNEG", "keywords": ["experimental de guayana", "uneg"]},
        {"nombre": "Universidad Nacional Experimental de los Llanos Ezequiel Zamora (UNELLEZ)", "siglas": "UNELLEZ", "keywords": ["llanos occidentales", "ezequiel zamora", "unellez"]},
        {"nombre": "Universidad Nacional Experimental Francisco de Miranda (UNEFM)", "siglas": "UNEFM", "keywords": ["francisco de miranda", "unefm"]},
        {"nombre": "Universidad Bolivariana de Venezuela (UBV)", "siglas": "UBV", "keywords": ["universidad bolivariana", "ubv"]},
        {"nombre": "Universidad Nacional Experimental Politécnica Antonio José de Sucre (UNEXPO)", "siglas": "UNEXPO", "keywords": ["antonio jose de sucre", "antonio josé de sucre", "unexpo", "politecnica antonio"]}
    ]

    # ─── CATÁLOGO OFICIAL DE CARRERAS Y TITULACIONES (OPSU / LOEU) ───────────────
    CATALOGO_CARRERAS = [
        # Derecho y Ciencias Políticas (específico antes de genérico)
        {"titulo": "Licenciada en Derecho y Ciencias Políticas", "keywords": ["licenciada en derecho y ciencias politicas", "licenciada en derecho y ciencias políticas", "licenciado en derecho y ciencias politicas", "licenciado en derecho y ciencias políticas"]},
        {"titulo": "Abogado", "keywords": ["titulo de abogado", "título de abogado", "titulo de abogada", "título de abogada"]},
        # Ingenierías
        {"titulo": "Ingeniero en Sistemas", "keywords": ["ingeniero en sistemas", "ingeniera en sistemas"]},
        {"titulo": "Ingeniero de Sistemas", "keywords": ["ingeniero de sistemas", "ingeniera de sistemas", "ingenieria de sistemas", "ingeniería de sistemas"]},
        {"titulo": "Ingeniero en Informática", "keywords": ["ingeniero en informatica", "ingeniero en informática", "ingenieria informatica", "ingeniero informatico"]},
        {"titulo": "Ingeniero de Telecomunicaciones", "keywords": ["ingeniero de telecomunicaciones", "ingenieria de telecomunicaciones", "ingeniero en telecomunicaciones"]},
        {"titulo": "Ingeniero Civil", "keywords": ["ingeniero civil", "ingeniera civil", "ingenieria civil"]},
        {"titulo": "Ingeniero Industrial", "keywords": ["ingeniero industrial", "ingeniera industrial", "ingenieria industrial"]},
        {"titulo": "Ingeniero Mecánico", "keywords": ["ingeniero mecanico", "ingeniero mecánico", "ingenieria mecanica"]},
        {"titulo": "Ingeniero Electricista", "keywords": ["ingeniero electricista", "ingeniero electrico", "ingeniero eléctrico", "ingenieria electrica"]},
        {"titulo": "Ingeniero Electrónico", "keywords": ["ingeniero electronico", "ingeniero electrónico", "ingenieria electronica"]},
        {"titulo": "Ingeniero Químico", "keywords": ["ingeniero quimico", "ingeniero químico", "ingenieria quimica"]},
        {"titulo": "Arquitecto", "keywords": ["titulo de arquitecto", "título de arquitecto", "titulo de arquitecta", "título de arquitecta"]},
        # Ciencias Sociales y Humanidades
        {"titulo": "Licenciado en Administración", "keywords": ["licenciado en administracion", "licenciado en administración", "licenciada en administracion", "licenciada en administración", "administracion comercial", "administracion de empresas"]},
        {"titulo": "Contador Público", "keywords": ["contador publico", "contador público", "contaduria publica", "contaduría pública", "licenciado en contaduria"]},
        {"titulo": "Licenciado en Comunicación Social", "keywords": ["licenciado en comunicacion social", "licenciado en comunicación social", "licenciada en comunicacion social", "licenciada en comunicación social"]},
        {"titulo": "Economista", "keywords": ["titulo de economista", "título de economista", "licenciado en economia", "licenciado en economía"]},
        {"titulo": "Licenciado en Psicología", "keywords": ["licenciado en psicologia", "licenciado en psicología", "licenciada en psicologia", "licenciada en psicología"]},
        {"titulo": "Licenciado en Educación", "keywords": ["licenciado en educacion", "licenciado en educación", "licenciada en educacion", "licenciada en educación", "educacion integral"]},
        {"titulo": "Licenciado en Estudios Internacionales", "keywords": ["licenciado en estudios internacionales", "licenciada en estudios internacionales", "estudios internacionales"]},
        {"titulo": "Licenciado en Relaciones Industriales", "keywords": ["licenciado en relaciones industriales", "licenciada en relaciones industriales", "relaciones industriales"]},
        # Ciencias de la Salud
        {"titulo": "Médico Cirujano", "keywords": ["medico cirujano", "médico cirujano", "medico cirujana", "médico cirujana"]},
        {"titulo": "Odontólogo", "keywords": ["titulo de odontologo", "título de odontólogo", "odontologo", "odontólogo", "odontologa", "odontóloga"]},
        {"titulo": "Farmacéutico", "keywords": ["farmaceutico", "farmacéutico", "farmaceutica", "farmacéutica"]},
        {"titulo": "Licenciado en Enfermería", "keywords": ["licenciado en enfermeria", "licenciado en enfermería", "licenciada en enfermeria", "licenciada en enfermería"]},
        {"titulo": "Licenciado en Bioanálisis", "keywords": ["licenciado en bioanalisis", "licenciado en bioanálisis", "licenciada en bioanalisis"]},
        {"titulo": "Licenciado en Fisioterapia", "keywords": ["licenciado en fisioterapia", "licenciada en fisioterapia", "fisioterapeuta"]},
        {"titulo": "Licenciado en Nutrición y Dietética", "keywords": ["nutricion y dietetica", "nutrición y dietética", "licenciado en nutricion"]},
        # Ciencias Básicas
        {"titulo": "Licenciado en Computación", "keywords": ["licenciado en computacion", "licenciado en computación", "ciencias de la computacion"]},
        {"titulo": "Licenciado en Biología", "keywords": ["licenciado en biologia", "licenciado en biología"]},
        {"titulo": "Licenciado en Química", "keywords": ["licenciado en quimica", "licenciado en química"]},
        {"titulo": "Licenciado en Física", "keywords": ["licenciado en fisica", "licenciado en física"]},
        {"titulo": "Licenciado en Matemática", "keywords": ["licenciado en matematica", "licenciado en matemática"]}
    ]

    # ─── FRASES DE CONTROL LEGAL Y DELIMITADORES DE PROTOCOLO ────────────────────
    FRASES_CONTROL_LEGAL = [
        "cumplio con todos los requisitos exigidos por las leyes",
        "cumplió con todos los requisitos exigidos por las leyes",
        "en nombre de la republica y por autoridad de la ley",
        "en nombre de la república y por autoridad de la ley",
        "se le confiere el titulo de",
        "se le confiere el título de",
        "confiere el titulo de",
        "confiere el título de",
        "reconozcase y tengase en toda la republica",
        "reconózcase y téngase en toda la república",
        "en fe de lo cual se firma el presente",
        "quedo registrado bajo el",
        "quedó registrado bajo el",
        "hago saber:",
        "hace saber:"
    ]

    @staticmethod
    def levenshtein_similarity(s1: str, s2: str) -> float:
        """Calcula el ratio de similitud difusa de Levenshtein entre dos cadenas (0.0 a 1.0)."""
        if not s1 or not s2:
            return 0.0
        s1, s2 = s1.lower().strip(), s2.lower().strip()
        if s1 == s2:
            return 1.0
        len1, len2 = len(s1), len(s2)
        dp = [[0] * (len2 + 1) for _ in range(len1 + 1)]
        for i in range(len1 + 1):
            dp[i][0] = i
        for j in range(len2 + 1):
            dp[0][j] = j
        for i in range(1, len1 + 1):
            for j in range(1, len2 + 1):
                cost = 0 if s1[i - 1] == s2[j - 1] else 1
                dp[i][j] = min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
        distance = dp[len1][len2]
        max_len = max(len1, len2)
        return max(0.0, 1.0 - (distance / max_len))



    @classmethod
    def extract_institution(cls, text: str) -> Optional[str]:
        """
        Extrae el nombre oficial de la institución universitaria mediante:
        1. Búsqueda exacta y coincidencia de patrones por Regex.
        2. Búsqueda difusa (Fuzzy Matching con Levenshtein) contra el Catálogo Maestro de 23 Universidades.
        """
        text_lower = text.lower()

        # 1. Búsqueda directa por Catálogo Maestro de Universidades (con límites de palabra exactos)
        for u in cls.CATALOGO_UNIVERSIDADES:
            for kw in u["keywords"]:
                if re.search(r'\b' + re.escape(kw) + r'\b', text_lower):
                    return u["nombre"]

        # 2. Búsqueda por Regex canónico con tolerancia a ortografía gótica
        m = re.search(
            r'(?:rep[uú]blica\s+[a-z\s]+)?\b((?:[uv]n[i1l]vers[i1l]da[db]|instituto\s+universitario|colegio\s+universitario)\s+[A-ZÁÉÍÓÚÑa-záéíóúñ\s]+?)(?=\n|faculta|república|el rector|por cuanto|legalmente|confiere|contiere|$)',
            text, re.IGNORECASE
        )
        if m:
            clean = ' '.join(m.group(1).strip().split())
            clean = re.sub(r'^[uv]n[i1l]vers[i1l]da[db]', 'Universidad', clean, flags=re.IGNORECASE)
            if len(clean) >= 8:
                # Comprobar si coincide por Fuzzy Matching con alguna universidad oficial
                best_match = None
                best_score = 0.0
                for u in cls.CATALOGO_UNIVERSIDADES:
                    score = cls.levenshtein_similarity(clean, u["nombre"])
                    for kw in u["keywords"]:
                        score_kw = cls.levenshtein_similarity(clean, kw)
                        if score_kw > score:
                            score = score_kw
                    if score > best_score:
                        best_score = score
                        best_match = u["nombre"]

                if best_score >= 0.72 and best_match:
                    return best_match
                return clean

        # 3. Fuzzy scan línea por línea contra el Catálogo Maestro
        lines = [line.strip() for line in text.split('\n') if len(line.strip()) >= 5]
        best_match = None
        best_score = 0.0
        for line in lines[:10]: # Las universidades siempre están en las primeras 10 líneas
            for u in cls.CATALOGO_UNIVERSIDADES:
                for kw in u["keywords"]:
                    score = cls.levenshtein_similarity(line, kw)
                    if score > best_score:
                        best_score = score
                        best_match = u["nombre"]

        if best_score >= 0.75 and best_match:
            return best_match

        if re.search(r'\bCentral\s+de\s+Venezuela\b|Facultad\s+de\s+Medicina|U\.?C\.?V\.?|M[eé]dic[oa]\s+Cirujan[oa]', text, re.IGNORECASE):
            return "Universidad Central de Venezuela (UCV)"
        elif re.search(r'\bSanta\s+Mar[ií1l]a\b|U\.?S\.?M\.?', text, re.IGNORECASE):
            return "Universidad Santa María (USM)"
        elif re.search(r'\bSim[oó]n\s+Bol[ií]var\b|U\.?S\.?B\.?', text, re.IGNORECASE):
            return "Universidad Simón Bolívar (USB)"
        elif re.search(r'\bCat[oó]lica\s+Andr[eé]s\s+Bello\b|U\.?C\.?A\.?B\.?', text, re.IGNORECASE):
            return "Universidad Católica Andrés Bello (UCAB)"
        elif re.search(r'\bde\s+Los\s+Andes\b|U\.?L\.?A\.?', text, re.IGNORECASE):
            return "Universidad de Los Andes (ULA)"
        elif re.search(r'\bdel\s+Zulia\b|L\.?U\.?Z\.?', text, re.IGNORECASE):
            return "Universidad del Zulia (LUZ)"
        elif re.search(r'\bde\s+Carabobo\b|U\.?C\.?\b', text, re.IGNORECASE):
            return "Universidad de Carabobo (UC)"
        elif re.search(r'\bMetropolitana\b|U\.?N\.?I\.?M\.?E\.?T\.?', text, re.IGNORECASE):
            return "Universidad Metropolitana (UNIMET)"
        elif re.search(r'\bde\s+Oriente\b|U\.?D\.?O\.?', text, re.IGNORECASE):
            return "Universidad de Oriente (UDO)"
        elif re.search(r'\bLisandro\s+Alvarado\b|U\.?C\.?L\.?A\.?', text, re.IGNORECASE):
            return "Universidad Centroccidental Lisandro Alvarado (UCLA)"
        elif re.search(r'\bPolit[eé]cnica\b|U\.?N\.?E\.?X\.?P\.?O\.?', text, re.IGNORECASE):
            return "UNEXPO"
        elif re.search(r'\bFuerzas\s+Armadas\b|U\.?N\.?E\.?F\.?A\.?', text, re.IGNORECASE):
            return "UNEFA"
        elif re.search(r'\bAlejandro\s+de\s+Humboldt\b|U\.?A\.?H\.?', text, re.IGNORECASE):
            return "Universidad Alejandro de Humboldt (UAH)"
        elif re.search(r'\bMonte[aá]vila\b|U\.?M\.?A\.?', text, re.IGNORECASE):
            return "Universidad Monteávila (UMA)"
        elif re.search(r'\bJos[eé]\s+Antonio\s+P[aá]ez\b|U\.?J\.?A\.?P\.?', text, re.IGNORECASE):
            return "Universidad José Antonio Páez (UJAP)"
        elif re.search(r'\bBicentenaria\s+de\s+Aragua\b|U\.?B\.?A\.?', text, re.IGNORECASE):
            return "Universidad Bicentenaria de Aragua (UBA)"
        elif re.search(r'\bBelloso\s+Chac[ií]n\b|U\.?R\.?B\.?E\.?', text, re.IGNORECASE):
            return "Universidad Dr. Rafael Belloso Chacín (URBE)"

        return None

    NOISE_TITULAR_RE = re.compile(
        r'\b(?:rep[uú]blica|bolivariana|venezuela|panam[aá]|universidad|universidab|instituto|colegio|'
        r'facultad|facultab|escuela|rector|rectora|vicerrector|secretar[ií][oa]|decano|decana|registrador|'
        r'ministerio|poder\s+popular|consejo|diploma|grado\s+acad[eé]mico|autoridad|autoridades|leyes|ley|requisitos|requerimientos|'
        r'exigid[oa]s?|cumpli[oó]|cumplid[oa]s?|todos|todas|nombre|unión|union|profesores|profesor|oficina|principal|registro|p[uú]blic[oa]|'
        r'trimestre|planilla|seg[uú]n|inscrito|respectivo|t[oó]mese|raz[oó]n|d[ií]as|mes|a[ñn]os?|ciudadan[oa]|'
        r't[ií1]tulo|[a-záéíóú]?[ií1]tulo|t[ií1]tvlo|t[l1ií]tulo|grado|licenciad[oa]|ingenier[ií]?[oa]|abogad[oa]|m[eé]dic[oa]|cirujan[oa]|odont[oó]log[oa]|odontolog[ií]a|'
        r'farmac[eé]utic[oa]|farmacia|arquitect[oa]|arquitectura|economista|econom[ií]a|contador|educaci[oó]n|'
        r'derecho|ciencias|pol[ií]ticas|medicina|sistemas|computaci[oó]n|inform[aá]tica|telecomunicaciones|'
        r'administraci[oó]n|contadur[ií]a|comunicaci[oó]n|enfermer[ií]a|psicolog[ií]a|humanidades|'
        r'relaciones|industriales|internacionales|estudios|nutrici[oó]n|diet[eé]tica|bioan[aá]lisis|fisioterapia|'
        r'filosof[ií]a|agronom[ií]a|veterinaria|biolog[ií]a|qu[ií]mica|f[ií]sica|matem[aá]tica|'
        r'promoci[oó]n|menci[oó]n|cum\s+laude|summa|magna|expediente|aprobado|'
        r'legalmente|autorizad[oa]|debidamente|reconocid[oa]|aut[oó]nom[oa]|experimental|nacional|privad[oa]|'
        r'presente|documento|pergamino|certificaci[oó]n|expedici[oó]n|cumplimiento|conformidad|disposiciones|'
        r'reglamento|estatuto|universitari[oa]|acad[eé]mic[oa]|profesional|soberan[oa]|independiente|'
        r'honor|honores|privilegios|derechos|deberes|inherentes|recon[oó]zcase|recon[oó]zcansele|t[eé]ngase|expide|expiden|firman|suscriben|'
        r'ciudad|estado|municipio|parroquia|distrito|capital|gaceta|oficial|decreto|resoluci[oó]n|art[ií]culo|c[oó]digo|federaci[oó]n|'
        r'registrado|libro|tomo|folio|acta|hago\s+saber|hace\s+saber|confiere|contiere|otorga|cual|por|con|para|'
        r'constar|firmado|sellado|caracas|m[eé]rida|maracaibo|valencia|barquisimeto)\b',
        re.IGNORECASE
    )

    @staticmethod
    def _collapse_spaced_name_lines(text: str) -> str:
        """Une líneas donde el nombre del graduando está impreso con interletrado ancho (ej: 'L U I S   J O S É   T O R R E S')."""
        out_lines = []
        for ln in text.splitlines():
            stripped = ln.strip()
            if re.match(r"^(?:[A-ZÁÉÍÓÚÑÜa-záéíóúñü]\s+){4,}[A-ZÁÉÍÓÚÑÜa-záéíóúñü]$", stripped):
                if re.search(r"\s{2,}", stripped):
                    groups = [re.sub(r"\s+", "", grp) for grp in re.split(r"\s{2,}", stripped)]
                    out_lines.append(" ".join(groups))
                    continue
            out_lines.append(ln)
        return "\n".join(out_lines)

    @classmethod
    def _clean_person_name(cls, raw: Optional[str]) -> Optional[str]:
        """Limpia prefijos/sufijos solemnes, bordes ornamentales y valida que sea un nombre humano real."""
        if not raw or not isinstance(raw, str):
            return None
        cand = ' '.join(raw.strip().split())

        # Eliminar artefactos de bordes ornamentales de pergaminos leídos por OCR (|, 1, !, ~, «, »)
        cand = re.sub(r'^(?:\s*[\|!~«»*_—–•·°º@^`´¨$/\\]+\s*|\s*\b[1lI|]\s+)+', '', cand).strip()
        cand = re.sub(r'(?:\s+[1lI|]\b\s*|\s*[\|!~«»*_—–•·°º@^`´¨$/\\]+\s*)+$', '', cand).strip()

        # Limpiar fórmulas introductorias repetidas (exigiendo límite de palabra/puntuación para NUNCA truncar Aura, Alejandro, Alberto, Bruno, Ingrid, Quevedo)
        for _ in range(4):
            cand = re.sub(
                r'^(?:[:;#\-,.\s]+|'
                r'(?:que|a\s+favor\s+de|otorgado\s+a|conferido\s+a|se\s+le\s+confiere\s+a|se\s+confiere\s+a|'
                r'a\s+la\s+ciudadana|al\s+ciudadano|el\s+ciudadano|la\s+ciudadana|'
                r'al\s+bachiller|a\s+la\s+bachiller|el\s+bachiller|la\s+bachiller|'
                r'al\s+graduando|a\s+la\s+graduanda|el\s+graduando|la\s+graduanda|'
                r'ciudadan[oa]|bachiller|joven|don|do[ñn]a|a|al|de|por)(?=[\s:;,.])[\s:;,.]*|'
                r'(?:br|lic|ing|dr|dra|sr|sra)(?:\.\s*|\s+))+',
                '',
                cand,
                flags=re.IGNORECASE
            ).strip()

        # Recortar cláusulas legales o biográficas posteriores en la misma línea
        cand = re.sub(
            r'\s*(?:,\s*)?(?:titular\s+de\s+la\s+c[eé]dula|portador(?:a)?\s+de\s+la\s+c[eé]dula|'
            r'identificad[oa]\s+con|con\s+c[eé]dula|titular|portador(?:a)?|c[eé]dula\s+de\s+identidad|'
            r'c[eé]dula|de\s+la\s+c[eé]dula|c\.?\s*[i1l|!]\.?(?:\s|[:#\-nN°º\d]|$)|n[°ºo.*]+\s*\d|nro\.?\s*\d|'
            r'pasaporte|natural\s+de\b|nacid[oa]\s+en\b|nacid[oa]\s+el\b|'
            r'venezolan[oa]\b|paname[ñn][oa]\b|colombian[oa]\b|mayor\s+de\s+edad|'
            r'quien\s+cumpli|ha\s+cumplido|cumpli[oó]|habiendo\s+cumplido|por\s+haber|por\s+lo\s+cual|'
            r'opt[oó]\s+al|aspir[oó]\s+al|para\s+optar|el\s+t[ií1]tulo|el\s+t[ií1]tvlo|el\s+grado|'
            r'se\s+le\s+confiere).*$',
            '',
            cand,
            flags=re.IGNORECASE | re.DOTALL
        ).strip()

        # Soportar formato "APELLIDOS, NOMBRES" (1 sola coma entre palabras puramente alfabéticas)
        if cand.count(',') == 1:
            left_p, right_p = [p.strip() for p in cand.split(',', 1)]
            if left_p and right_p and len(right_p.split()) <= 3:
                cand = f"{left_p} {right_p}"

        # Eliminar dígito aislado residual al final de la línea producto de mancha o sello (ej: "Luis José Torres 2")
        cand = re.sub(r'\s+\d{1,2}$', '', cand).strip()
        cand = cand.strip(" ,;:-#*\"'()[]{}|!~«»_—–`´^¨")
        if not (5 <= len(cand) <= 72):
            return None

        # Corregir confusión óptica puntual 0->O/o y 1->I/i tanto en MAYÚSCULAS como en Title Case ("Lu1s J0sé")
        raw_tokens = []
        for tok in cand.split():
            t_clean = re.sub(r'[`´^¨~«»"“”|_*/\\@$]+', '', tok).strip(".,;:")
            if not t_clean:
                continue
            t_fixed = re.sub(r'(?<=[A-ZÁÉÍÓÚÑÜ])0(?=[A-ZÁÉÍÓÚÑÜ]|$)', 'O', t_clean)
            t_fixed = re.sub(r'(?<=[A-Za-zÁÉÍÓÚÑÜáéíóúñü])0(?=[a-záéíóúñü]|$)', 'o', t_fixed)
            t_fixed = re.sub(r'(?<=[A-ZÁÉÍÓÚÑÜ])1(?=[A-ZÁÉÍÓÚÑÜ]|$)', 'I', t_fixed)
            t_fixed = re.sub(r'(?<=[A-Za-zÁÉÍÓÚÑÜáéíóúñü])1(?=[a-záéíóúñü]|$)', 'i', t_fixed)
            raw_tokens.append(t_fixed)

        # Eliminar letra suelta residual al final producto de filigrana gótica o sello (ej: "Tatiana María Quesada Vargas E")
        if len(raw_tokens) >= 3 and len(raw_tokens[-1]) == 1:
            raw_tokens = raw_tokens[:-1]

        # Corregir confusión gótica/Fraktur frecuente en apellidos venezolanos/latinoamericanos (V <-> Y)
        fraktur_surname_map = {
            "yargas": "Vargas",
            "yega": "Vega",
            "yaldez": "Valdez",
            "yelasquez": "Velásquez",
            "yelásquez": "Velásquez",
            "yillalobos": "Villalobos",
            "yásquez": "Vásquez",
            "yasquez": "Vásquez",
            "yalencia": "Valencia",
        }
        raw_tokens = [
            fraktur_surname_map.get(t.lower(), t)
            for t in raw_tokens
        ]

        cand = ' '.join(raw_tokens)
        if not (5 <= len(cand) <= 72):
            return None
        if re.search(r'\d', cand):
            return None
        if cls.NOISE_TITULAR_RE.search(cand):
            return None
        # Rechazar frases en minúscula completa (los nombres reales siempre llevan mayúsculas iniciales)
        if cand == cand.lower():
            return None

        # Ningún nombre humano empieza con artículo/preposición ni termina con preposición/artículo
        stop_words = {
            "el", "la", "los", "las", "un", "una", "unos", "unas",
            "de", "del", "al", "a", "en", "por", "para", "con", "sin",
            "y", "e", "o", "u", "que", "se", "su", "sus", "este", "esta", "estos", "estas",
            "es", "ha", "han", "fue", "son", "como", "mas", "más"
        }
        if raw_tokens[0].lower() in stop_words or raw_tokens[-1].lower() in stop_words:
            return None

        # Exigir al menos 2 palabras sustantivas reales (no artículos/preposiciones) de >= 2 letras
        substantive_words = [
            t for t in raw_tokens
            if len(t) >= 2 and t.lower() not in stop_words
        ]
        if len(substantive_words) < 2:
            return None
        # Además, exigir que las palabras sustantivas parezcan nombres propios (al menos 2 con mayúscula inicial)
        cap_substantive = [t for t in substantive_words if t[0].isupper()]
        if len(cap_substantive) < 2:
            return None

        if not (2 <= len(raw_tokens) <= 7):
            return None
        token_re = re.compile(r"^[A-ZÁÉÍÓÚÑÜa-záéíóúñü]+(?:['’-][A-ZÁÉÍÓÚÑÜa-záéíóúñü]+)*$")
        alpha_words = [t for t in raw_tokens if len(t) >= 2 and token_re.match(t)]
        if len(alpha_words) < 2:
            return None
        if not all(1 <= len(t) <= 28 and token_re.match(t) for t in raw_tokens):
            return None
        return cand

    @classmethod
    def extract_titular(cls, text: str) -> Optional[str]:
        """
        Extrae el nombre y apellidos completos del graduando / titular del diploma.
        Soporta formatos ULA, UCV, USM, USMA, LUZ, UC, UPEL y extranjeros tanto multilínea como en línea continua.
        """
        if not text or not isinstance(text, str):
            return None

        norm_text = cls._collapse_spaced_name_lines(text)
        name_chars = r"[A-ZÁÉÍÓÚÑÜa-záéíóúñü01'’`´.\-\s]"
        border_pre = r"(?:[\|!~«»*_—–•·`´\s]|\b1\s+)*"
        border_post = r"(?:\s+1\b|[\|!~«»*_—–•·`´\s])*"
        delim_lookahead = (
            r'(?=\n|;|\s+(?:titular|portador|identificad[oa]|natural\s+de|nacid[oa]|venezolan[oa]|paname[ñn][oa]|'
            r'mayor\s+de\s+edad|c[eé]dula|c\.?\s*[i1l|!]\.?\b|pasaporte|quien\s+cumpli|ha\s+cumplido|'
            r'cumpli[oó]|habiendo\s+cumplido|por\s+haber|por\s+lo\s+cual|opt[oó]\s+al|aspir[oó]\s+al|'
            r'para\s+optar|el\s*t[ií1]tulo|el\s*t[ií1]tvlo|el\s*grado|$)|,\s*(?:titular|portador|identificad[oa]|natural|nacid[oa]|venezolan[oa]|paname[ñn][oa]|colombian[oa]|mayor|c[eé]dula|c\.?\s*[i1l|!]|quien|ha\s+cumplido|habiendo))'
        )

        patrones = [
            # Patrón 1 (Rectoral ULA / UCV / LUZ): "Hace saber: Que (el ciudadano/bachiller) [NOMBRE]"
            rf'(?:[hfl1i]a[cg][eo]\s+sa[bh]er\s*[:;.]?\s*\n*(?:que\s*[:;.]?\s*\n*)?(?:(?:el|la)\s+(?:ciudadan[oa]|bachiller)\s*[:;.]?\s*\n*)?)\n*{border_pre}({name_chars}{{5,72}}?){border_post}{delim_lookahead}',
            # Patrón 2 (Concesión directa USM / USMA / privadas, con tolerancia gótica Confiere/Gonfiere/Conficre/Lonfiere):
            rf'(?:hacen\s+constar\s*(?:que)?|hace\s+constar\s*(?:que)?|certifica(?:n|mos)?\s+que|expide(?:n)?\s+el\s+presente\s+(?:t[ií1]tulo|diploma)\s+a|(?:se\s+le\s+)?(?:[cglo]on[ftjl][i1l][ce]re(?:n)?|conjiere|otorga(?:n)?|reconoce(?:n)?)\s+(?!\s*(?:el|la)\s+(?:t[ií1]tulo|grado|presente\s+t[ií1]tulo))(?:el\s+presente\s+diploma\s+a|a\s+la\s+ciudadana|al\s+ciudadano|al\s+bachiller|a\s+la\s+bachiller|a\s+favor\s+de|a\s+la|al|a)?)\s*[:;#-]?\s*\n*{border_pre}({name_chars}{{5,72}}?){border_post}{delim_lookahead}',
            # Patrón 3 (Invertido UCV / ULA / UPEL multilínea o continuo): "el Título de\n[CARRERA]\na / al ciudadano:\n[NOMBRE]"
            rf'(?:t[ií1]tulo|grado|diploma)\s+(?:de|be)\s*[:#-]?\s*(?:[^\n]{{2,80}}\n?){{1,3}}?\s*(?:^|\n|\s)(?:a\s+la\s+ciudadana|al\s+ciudadano|al\s+bachiller|a\s+la\s+bachiller|a\s+favor\s+de|otorgado\s+a|a\s+la|al|a)\s*[:;#-]?\s*\n*{border_pre}({name_chars}{{5,72}}?){border_post}{delim_lookahead}',
            # Patrón 4 (Cumplimiento): "Por cuanto (el ciudadano/bachiller) [NOMBRE] ha cumplido..."
            rf'por\s+cuanto\s*[:;#-]?\s*\n*(?:(?:el|la|al)\s+(?:ciudadan[oa]|bachiller)\s*[:;#-]?\s*\n*)?{border_pre}({name_chars}{{5,72}}?){border_post}{delim_lookahead}',
            # Patrón 5 (Anclaje inverso antes de Cédula / C.l. / datos biográficos del graduando)
            rf'(?:^|\n|:\s*|que\s+){border_pre}([A-ZÁÉÍÓÚÑÜ]{name_chars}{{4,68}}?){border_post}\s*(?:,\s*(?:venezolan[oa]|natural\s+de\s+[^,\n]{{2,40}}|nacid[oa]\s+[^,\n]{{2,40}}|mayor\s+de\s+edad)\s*)*[,\s]+(?:titular\s+de\s+la\s+c[eé]dula|portador(?:a)?\s+de\s+la\s+c[eé]dula|identificad[oa]\s+con|c[eé]dula\s+de\s+[i1l|]dent[i1l|]dad|c\.?\s*[i1l|!]\.?\s*(?:n[°ºo.*]*|nro\.?)?\s*[:#-]?\s*[vVeEpPuUyY\d])',
            # Patrón 6 (Etiqueta explícita)
            rf'(?:graduand[oa]|egresad[oa]|otorgado\s+a|conferido\s+a|nombre\s+y\s+apellido[s]?|nombre\s+completo|ciudadan[oa]\s*[:#-]|bachiller\s*[:#-]|titular\s*[:#-])\s*[:#-]?\s*(?!de\s+la\s+c[eé]dula){border_pre}({name_chars}{{5,68}}?){border_post}(?=\n|;|$)'
        ]

        for pat in patrones:
            for m in re.finditer(pat, norm_text, re.IGNORECASE):
                cleaned = cls._clean_person_name(m.group(1))
                if cleaned:
                    return cleaned

        # Patrón 7: Anclaje por proximidad de línea inmediatamente anterior a Cédula / "el título de" / "natural de" / "ha cumplido"
        raw_lines = [ln.strip() for ln in norm_text.splitlines() if ln.strip()]
        anchor_re = re.compile(
            r'(?:titular\s+de\s+la\s+c[eé]dula|portador(?:a)?\s+de\s+la\s+c[eé]dula|identificad[oa]\s+con|'
            r'c[eé]dula\s+de\s+[i1l|]dent[i1l|]dad|c\.?\s*[i1l|!]\.?\s*(?:n[°ºo.*]*|nro\.?)?\s*[:#\-.,]?\s*[vVeEuUyY\d]|'
            r'\b[vVeEuUyY]\s*[-—–.:/~]?\s*\d{1,2}(?:\s*[.,·]\s*|\s+)\d{3}(?:\s*[.,·]\s*|\s+)\d{3}\b|'
            r'\b[vVeE]\s*[-—–.]?\s*\d{7,8}\b|\b[1-9]\d?\s*\.\s*\d{3}\s*\.\s*\d{3}\b|'
            r'natural\s+de\s+[a-záéíóúñ]|ha\s+cumplido\s+con\s+todos\s+los\s+requisitos|'
            r'cumpli[oó]\s+con\s+todos\s+los\s+requisitos|\b(?:el\s+t[ií1]tulo\s+(?:de|be)|el\s+grado\s+(?:de|be)|(?:opt[oó]|aspir[oó]|optar)\s+al\s+(?:t[ií1]tulo|grado))\b)',
            re.IGNORECASE
        )
        for idx, ln in enumerate(raw_lines):
            if anchor_re.search(ln):
                prefix_part = anchor_re.split(ln, maxsplit=1)[0]
                same_line_cand = cls._clean_person_name(prefix_part)
                if same_line_cand:
                    return same_line_cand
                for back in (1, 2):
                    if idx - back >= 0:
                        prev_cand = cls._clean_person_name(raw_lines[idx - back])
                        if prev_cand:
                            return prev_cand

        # Patrón 8: Escaneo de línea autónoma en el cuerpo central (excluyendo encabezados y bloque final de firmas)
        closing_re = re.compile(
            r'(?:en\s+fe\s+de\s+lo\s+cual|dado,\s*(?:firmado|sellado)|dado\s+en\s+|firmado\s+en\s+|'
            r't[oó]mese\s+raz[oó]n|qued[oó]\s+registrado)',
            re.IGNORECASE
        )
        authority_line_re = re.compile(r'\b(?:rector|secretari[oa]|decan[oa]|registrador|director)\b', re.IGNORECASE)
        for idx, ln in enumerate(raw_lines):
            if closing_re.search(ln):
                break
            next_ln = raw_lines[idx + 1] if idx + 1 < len(raw_lines) else ""
            if authority_line_re.search(next_ln):
                continue
            cand = cls._clean_person_name(ln)
            if cand:
                return cand

        return None

    @classmethod
    def extract_degree(cls, text: str) -> Optional[str]:
        """
        Extrae la denominación exacta del título o grado académico conferido mediante:
        1. Extracción contextual por patrones solemnes ("el título de...", "optar al título de...").
        2. Búsqueda exacta y coincidencia de patrones por Regex.
        3. Fuzzy Matching contra el Catálogo Oficial de Titulaciones y Carreras (OPSU/LOEU).
        """
        # 1. Patrones regex contextuales con delimitadores solemnes (máxima prioridad)
        patrones = [
            r'(?:optar\s+al\s+t[ií1]tulo\s+(?:de|be)|el\s+t[ií1]tulo\s+(?:de|be)|el\s+grado\s+(?:de|be)|t[ií1]tulo\s+(?:de|be)|conferirle\s+el\s+t[ií1]tulo\s+(?:de|be))\s*\n*([A-ZÁÉÍÓÚÑa-záéíóúñ\s]+?)(?=\n\s*(?:t[oó]mese\s+raz[oó]n|en\s+la\s+secretar[ií]a|por\s+haber|cumplido|con\s+to[bd]os|en\s+fe|dado|para\s+ejercer|a\s+los|el\s+veinti|\d{1,2}\s+(?:de|be)|[a-z]+\s+(?:de|be)\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|$))',
            r'\b((?:Licenciad[oa]|Ingenier[oa]|Abogad[oa]|Arquitect[oa]|M[eé]dic[oa]\s+Cirujan[oa]|Odont[oó]log[oa]|Farmac[eé]utic[oa]|Especialista|Mag[ií]ster|Doctor[a]?)\s+(?:en|de)?\s+[A-ZÁÉÍÓÚÑa-záéíóúñ\s]{3,45}?)(?=\n\s*(?:t[oó]mese\s+raz[oó]n|en\s+la\s+secretar[ií]a|por\s+haber|cumplido|con\s+to[bd]os|en\s+fe|dado|para\s+ejercer|a\s+los|el\s+veinti|\d{1,2}\s+(?:de|be)|[a-z]+\s+(?:de|be)\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|$)|$)'
        ]
        for pat in patrones:
            m = re.search(pat, text, re.IGNORECASE)
            if m:
                cand = ' '.join(m.group(1).strip().split())
                cand = re.sub(r'^[oO0]\s+', '', cand)
                cand = re.sub(r'\s*(?:t[oó]mese\s+raz[oó]n|en\s+la\s+secretar[ií]a|t[oó]mese|tomese|raz[oó]n|por\s+haber).*$', '', cand, flags=re.IGNORECASE)
                if len(cand) >= 4:
                    best_match = None
                    best_score = 0.0
                    for c in cls.CATALOGO_CARRERAS:
                        score_title = cls.levenshtein_similarity(cand, c["titulo"])
                        score_kw = max([cls.levenshtein_similarity(cand, kw) for kw in c["keywords"]]) if c["keywords"] else 0.0
                        top_s = max(score_title, score_kw)
                        if top_s > best_score:
                            best_score = top_s
                            best_match = c["titulo"]
                    if best_score >= 0.98:
                        return cand
                    if best_score >= 0.72 and best_match:
                        return best_match
                    return cand

        text_lower = text.lower()

        # 2. Búsqueda directa por Catálogo Oficial de Carreras (Keywords de alta precisión)
        for c in cls.CATALOGO_CARRERAS:
            for kw in c["keywords"]:
                if kw in text_lower:
                    return c["titulo"]

        # 3. Carreras de Salud
        if re.search(r'm[eé]dic[oa]\s+cirujan[oa]', text, re.IGNORECASE):
            return "Médico Cirujano"
        if re.search(r'odont[oó]log[oa]', text, re.IGNORECASE):
            return "Odontólogo"
        if re.search(r'farmac[eé]utic[oa]', text, re.IGNORECASE):
            return "Farmacéutico"
        if re.search(r'enfermer[ií][oa]', text, re.IGNORECASE):
            return "Licenciado en Enfermería"

        # 4. Derecho y Ciencias Políticas
        if re.search(r'derecho\s+y\s+ciencias\s+pol[ií]ticas', text, re.IGNORECASE):
            return "Licenciada en Derecho y Ciencias Políticas"
        if re.search(r'\babogad[oa]\b', text, re.IGNORECASE):
            return "Abogado"

        # 5. Ingenierías (Mapeo canónico exacto con tolerancia ortográfica)
        if re.search(r'ingenier[ií][oa]\s+(?:en|de)?\s*s[i1l]st[e3]mas?', text, re.IGNORECASE):
            return "Ingeniero de Sistemas"
        if re.search(r'ingenier[ií][oa]\s+(?:en|de)?\s*inform[aá]t[i1]ca', text, re.IGNORECASE):
            return "Ingeniero en Informática"
        if re.search(r'ingenier[ií][oa]\s+(?:en|de)?\s*telecomunicacion(?:es)?', text, re.IGNORECASE):
            return "Ingeniero de Telecomunicaciones"
        if re.search(r'ingenier[ií][oa]\s+c[i1l]v[i1l]l', text, re.IGNORECASE):
            return "Ingeniero Civil"
        if re.search(r'ingenier[ií][oa]\s+[i1l]ndustr[i1l]al', text, re.IGNORECASE):
            return "Ingeniero Industrial"
        if re.search(r'ingenier[ií][oa]\s+mec[aá]n[i1l]c[oa]', text, re.IGNORECASE):
            return "Ingeniero Mecánico"
        if re.search(r'ingenier[ií][oa]\s+(?:el[eé]ctr[i1l]c[oa]|electr[i1l]c[i1l]sta)', text, re.IGNORECASE):
            return "Ingeniero Electricista"
        if re.search(r'ingenier[ií][oa]\s+electr[oó]n[i1l]c[oa]', text, re.IGNORECASE):
            return "Ingeniero Electrónico"
        if re.search(r'ingenier[ií][oa]\s+qu[ií1]m[i1l]c[oa]', text, re.IGNORECASE):
            return "Ingeniero Químico"
        if re.search(r'arqu[i1]tect[oa]', text, re.IGNORECASE):
            return "Arquitecto"

        # 6. Ciencias Económicas, Administrativas y Sociales
        if re.search(r'contadur[ií]a\s+p[uú]bl[i1l]ca|contador\s+p[uú]bl[i1l]co', text, re.IGNORECASE):
            return "Contador Público"
        if re.search(r'adm[i1l]n[i1l]strac[i1][oó]n\s+(?:de\s+empresas|comercial)?', text, re.IGNORECASE):
            return "Licenciado en Administración"
        if re.search(r'comun[i1l]cac[i1][oó]n\s+soc[i1l]al', text, re.IGNORECASE):
            return "Licenciado en Comunicación Social"
        if re.search(r'econom[ií]a|econom[i1l]sta', text, re.IGNORECASE):
            return "Economista"
        if re.search(r'ps[i1l]colog[ií]a|ps[i1l]c[oó]log[oa]', text, re.IGNORECASE):
            return "Licenciado en Psicología"
        if re.search(r'educac[i1][oó]n', text, re.IGNORECASE):
            return "Licenciado en Educación"
        if re.search(r'computac[i1][oó]n', text, re.IGNORECASE):
            return "Licenciado en Computación"

        # 7. TSU (Técnico Superior Universitario)
        tsu_m = re.search(r'(?:t[eé]cnic[oa]\s+superior\s+universitari[oa]|t\.?s\.?u\.?)\s+(?:en|de)?\s+([A-ZÁÉÍÓÚÑa-záéíóúñ\s]{3,40})', text, re.IGNORECASE)
        if tsu_m:
            return f"Técnico Superior Universitario en {tsu_m.group(1).strip()}"

        return None

    @classmethod
    def extract_faculty(cls, text: str) -> Optional[str]:
        """Extrae la Facultad o Escuela si figura en el encabezado."""
        m = re.search(r'\b((?:Faculta[db]|Escuela)\s+(?:[db]e)?\s+[A-ZÁÉÍÓÚÑa-záéíóúñ\s]+?)(?=\n|Legalmente|El Rector|Confiere|Contiere|Por cuanto|Dado|En fe|el título|el titulo|el grado|$)', text, re.IGNORECASE)
        if m:
            cand = ' '.join(m.group(1).strip().split())
            cand = re.sub(r'Facultab', 'Facultad', cand, flags=re.IGNORECASE)
            cand = re.sub(r'\bbe\b', 'de', cand, flags=re.IGNORECASE)
            return cand
        return None

    @classmethod
    def extract_date(cls, text: str) -> Optional[str]:
        """
        Convierte fechas escritas en palabras (ej: 'veinticinco de mayo de dos mil uno') o numéricas a formato DD/MM/YYYY.
        """
        text_clean = text.lower()

        # 1. Fecha escrita en letras con soporte de variantes góticas y prefijos solemnes (priorizando fechas de expedición sobre fechas de nacimiento)
        pat_escrita = r'(?:el|a\s+los|en\s+[a-záéíóúñ,\s]+,\s*(?:el|al)?)?\s*\b([a-záéíóúñ\d\s]+?)\s+(?:de|be|del\s+mes\s+de)\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+(?:de|be|del\s+a[ñn]o\s+(?:de|be)?|del\s+a[ñn]o)?\s+([a-záéíóúñ\d\s]+)'
        written_candidates = []
        for m in re.finditer(pat_escrita, text_clean):
            dia_raw = m.group(1).strip()
            words = dia_raw.split()
            dia = None
            for i in range(len(words) - 1, -1, -1):
                w = words[i]
                if i >= 2 and f"{words[i-2]} {words[i-1]} {words[i]}" in cls.NUMS:
                    val = cls.NUMS[f"{words[i-2]} {words[i-1]} {words[i]}"]
                    if 1 <= val <= 31:
                        dia = val
                        break
                if w in cls.NUMS and 1 <= cls.NUMS[w] <= 31:
                    dia = cls.NUMS[w]
                    break
                if w.isdigit() and 1 <= int(w) <= 31:
                    dia = int(w)
                    break

            mes = cls.MESES.get(m.group(2).strip())
            ano_str = m.group(3).strip().split('\n')[0].strip()
            ano = cls._parse_spanish_year(ano_str)

            if dia and mes and ano:
                ctx_before = text_clean[max(0, m.start() - 35):m.start()]
                is_birth = bool(re.search(r'\b(?:nacid[oa]|nacimiento)\b', ctx_before))
                written_candidates.append((is_birth, f"{dia:02d}/{mes}/{ano}"))

        for is_birth, formatted in written_candidates:
            if not is_birth:
                return formatted
        if written_candidates:
            # Si la única fecha escrita era de nacimiento, verificar primero si existe fecha numérica de expedición más adelante
            pass

        # 2. Fecha numérica con validación estricta de rangos de calendario (ignorando fechas de nacimiento si hay otra)
        numeric_candidates = []
        for nm in re.finditer(r'\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b', text):
            d, m_num, y = int(nm.group(1)), int(nm.group(2)), int(nm.group(3))
            if len(nm.group(3)) == 2:
                y = 2000 + y if y < 50 else 1900 + y
            ctx_before = text_clean[max(0, nm.start() - 35):nm.start()]
            is_birth = bool(re.search(r'\b(?:nacid[oa]|nacimiento)\b', ctx_before))
            if 1 <= d <= 31 and 1 <= m_num <= 12 and 1950 <= y <= 2050:
                numeric_candidates.append((is_birth, f"{d:02d}/{m_num:02d}/{y}"))
            elif 1 <= m_num <= 31 and 1 <= d <= 12 and 1950 <= y <= 2050:
                numeric_candidates.append((is_birth, f"{m_num:02d}/{d:02d}/{y}"))

        for is_birth, formatted in numeric_candidates:
            if not is_birth:
                return formatted
        if written_candidates:
            return written_candidates[-1][1]
        if numeric_candidates:
            return numeric_candidates[-1][1]

        return None

    @classmethod
    def _parse_spanish_year(cls, ano_str: str) -> Optional[int]:
        clean = ano_str.lower().strip()
        m4 = re.search(r'\b(19\d{2}|20\d{2})\b', clean)
        if m4:
            return int(m4.group(1))

        base = 0
        if 'dos mil' in clean or 'bos mil' in clean:
            base = 2000
            rem = clean.replace('dos mil', '').replace('bos mil', '').strip()
        elif 'mil novecientos' in clean:
            base = 1900
            rem = clean.replace('mil novecientos', '').strip()
        else:
            rem = ''

        if not rem and base > 0:
            return base

        # Limpiar puntuación final y normalizar OCR en palabras de años ("d1eciocho", "dieci0cho", "diecioch")
        rem_norm = re.sub(r'[^a-záéíóúñ0-9\s]', ' ', rem)
        rem_norm = rem_norm.replace('0', 'o').replace('1', 'i')
        fuzzy_year_tokens = [
            (r'\bdiec[ií]?och[oa]?\b', 18),
            (r'\bdiec[ií]?nuev[eo]?\b', 19),
            (r'\bdiec[ií]?siet[eo]?\b', 17),
            (r'\bdiec[ií]?s[eé][ií]s?\b', 16),
            (r'\bveint[ií]?un[oa]?\b', 21),
            (r'\bveint[ií]?d[oó]s\b', 22),
            (r'\bveint[ií]?tr[eé]s\b', 23),
            (r'\bveint[ií]?cuatr[oa]\b', 24),
            (r'\bveint[ií]?cinc[oa]\b', 25),
            (r'\bveint[ií]?s[eé][ií]s\b', 26),
            (r'\bveint[ií]?siet[eo]\b', 27),
            (r'\bveint[ií]?och[oa]\b', 28),
            (r'\bveint[ií]?nuev[eo]\b', 29),
        ]

        sub_val = 0
        for w in rem_norm.split():
            if w in cls.NUMS:
                sub_val += cls.NUMS[w]
            elif w.isdigit():
                sub_val += int(w)
            else:
                for pat_y, val_y in fuzzy_year_tokens:
                    if re.fullmatch(pat_y, w):
                        sub_val += val_y
                        break

        return base + sub_val if (base > 0 and sub_val > 0) else (base if base > 0 else None)

    @staticmethod
    def _normalize_cedula_digits(raw_num: str) -> str:
        """Corrige confusiones ópticas comunes (O/Q/D->0, I/l/|/!->1, Z->2, S/$->5, B->8) en bloques numéricos de cédula."""
        mapping = {
            'O': '0', 'o': '0', 'Q': '0', 'D': '0',
            'I': '1', 'l': '1', '|': '1', '!': '1',
            'Z': '2', 'z': '2',
            'S': '5', 's': '5', '$': '5',
            'B': '8'
        }
        return ''.join(mapping.get(ch, ch) for ch in raw_num)

    @classmethod
    def _format_ven_cedula(cls, prefix: str, digits_raw: str, keep_compact: bool = False) -> Optional[str]:
        fixed = cls._normalize_cedula_digits(digits_raw)
        only_digits = re.sub(r'\D', '', fixed)
        if not (5 <= len(only_digits) <= 9):
            return None
        pref = (prefix or 'V').upper()
        if pref in ('U', 'Y'):
            pref = 'V'
        if pref not in ('V', 'E', 'P'):
            pref = 'V'
        if keep_compact:
            return f"{pref}{only_digits}"
        if len(only_digits) == 8:
            return f"{pref}-{only_digits[:2]}.{only_digits[2:5]}.{only_digits[5:]}"
        if len(only_digits) == 7:
            return f"{pref}-{only_digits[:1]}.{only_digits[1:4]}.{only_digits[4:]}"
        if len(only_digits) == 6:
            return f"{pref}-{only_digits[:3]}.{only_digits[3:]}"
        return f"{pref}-{only_digits}"

    @classmethod
    def extract_cedula(cls, text: str) -> Optional[str]:
        """
        Extrae la cédula de identidad o documento de identidad si figura en el cuerpo o notas marginales.
        Soporta:
          - 'V - 28.315.101', 'V—23. 916. 908', 'U-23.916.908' (confusión óptica U/Y->V)
          - 'V20797183' (compacto)
          - 'Cédula de Identidad N° 28.315.101', 'C.l. N° 20.797.183' (confusión óptica C.I. -> C.l. / C.1.)
          - 'N° 23.916.908' / 'Nº 20797183' (notas marginales superiores/inferiores)
          - '8-66-581' (identificación internacional)
        """
        if not text or not isinstance(text, str):
            return None

        num_ocr_grp = r'[0-9OQoDIl|!ZzSs$B]'
        grouped_thousands = rf'{num_ocr_grp}{{1,2}}(?:\s*[.,\'’·]\s*|\s+){num_ocr_grp}{{3}}(?:\s*[.,\'’·]\s*|\s+){num_ocr_grp}{{3}}'

        # 1. Formato venezolano compacto explícito sin separadores: V20797183 / E82345678
        m_compact = re.search(r'\b([VvEe])(\d{6,9})\b', text)
        if m_compact:
            return f"{m_compact.group(1).upper()}{m_compact.group(2)}"

        # 2. Formato venezolano explícito con puntos/comas/espacios/guiones largos (V-, E-, o U-/Y- con miles punteados)
        m_ven = re.search(
            rf'\b([VvEe])\s*[-—–.:/~]?\s*({grouped_thousands}|{num_ocr_grp}{{6,9}})\b',
            text
        )
        if m_ven:
            formatted = cls._format_ven_cedula(m_ven.group(1), m_ven.group(2), keep_compact=False)
            if formatted:
                return formatted

        m_ven_uy = re.search(rf'\b([UuYy])\s*[-—–.:/~]\s*({grouped_thousands})\b', text)
        if m_ven_uy:
            formatted = cls._format_ven_cedula('V', m_ven_uy.group(2), keep_compact=False)
            if formatted:
                return formatted

        # 3. Formato internacional con guiones (ej. Panamá: 8-66-581, 8-888-1234)
        m_int = re.search(r'\b(\d{1,2}-\d{2,4}-\d{3,5})\b', text)
        if m_int:
            return m_int.group(1)

        # 4. Formato con etiqueta explícita (incluye C.l., C.1., Ced., Identidad N°, Nro, etc.)
        m_lbl = re.search(
            rf'(?:c[eéc]dula(?:\s+de\s+[i1l|]dent[i1l|]dad)?|documento\s+de\s+[i1l|]dent[i1l|]dad|\bc\.?\s*[i1l|!]\.?(?=\s|[:#\-.,nN°º\d])|\bced\.?)\s*'
            rf'(?:personal\s*|de\s+[i1l|]dent[i1l|]dad\s*|venezolan[oa]\s*|n[°ºo0*ª.]*\s*|nro\.?\s*|n[uú]m(?:ero)?\.?\s*|[:#\-—–.,]\s*)*'
            rf'([VvEePpUuYy]?\s*[-—–.:/~]?\s*{grouped_thousands}|[VvEePp]?\s*[-—–.]?\s*{num_ocr_grp}{{6,9}}|[A-Za-z]{{1,3}}[-\s]?\d{{5,9}}|\d{{1,2}}-\d{{2,4}}-\d{{3,5}})',
            text,
            re.IGNORECASE
        )
        if m_lbl:
            raw_val = m_lbl.group(1).strip()
            if re.match(r'^\d{1,2}-\d{2,4}-\d{3,5}$', raw_val):
                return raw_val
            pref_m = re.match(r'^([VvEePpUuYy])\s*[-—–.:/~]?\s*(.+)$', raw_val)
            if pref_m:
                formatted = cls._format_ven_cedula(pref_m.group(1), pref_m.group(2), keep_compact=False)
                if formatted:
                    return formatted
            digits_candidate = cls._normalize_cedula_digits(raw_val)
            only_d = re.sub(r'\D', '', digits_candidate)
            if 6 <= len(only_d) <= 9:
                formatted = cls._format_ven_cedula('V', digits_candidate, keep_compact=False)
                if formatted:
                    return formatted
            if any(ch.isdigit() for ch in raw_val):
                return re.sub(r'\s+', '', raw_val.upper())

        # 5. Nota marginal con "N° / Nº / Nro." seguido de 7-8 dígitos venezolanos (con o sin puntos)
        m_nro = re.search(
            rf'\b(?:n[°ºo*ª]+|nro\.?)\s*[:#\-—–.]?\s*([1-9]\d?(?:\s*[.,·]\s*\d{{3}}){{2}}|[1-9]\d{{6,7}})\b',
            text,
            re.IGNORECASE
        )
        if m_nro:
            formatted = cls._format_ven_cedula('V', m_nro.group(1), keep_compact=False)
            if formatted:
                return formatted

        # 6. Pasaporte explícito
        m_pass = re.search(r'\bpasaporte\s*(?:n[°ºo.]*|nro\.?)?\s*[:#-]?\s*([A-Z0-9\-]{6,14})\b', text, re.IGNORECASE)
        if m_pass and any(ch.isdigit() for ch in m_pass.group(1)):
            return m_pass.group(1).upper()

        # 7. Fallback de nota marginal: patrón numérico de cédula venezolana con puntos de miles (soporta espacios junto al punto: "23. 916. 908")
        m_dots = re.search(r'\b([1-9]\d?\s*\.\s*\d{3}\s*\.\s*\d{3})\b', text)
        if m_dots:
            return cls._format_ven_cedula('V', m_dots.group(1), keep_compact=False)

        return None

    @classmethod
    def extract_registro_universitario(cls, text: str) -> Dict[str, Optional[str]]:
        """Extrae metadatos registrales (libro, tomo, folio, acta) si figuran en el diploma."""
        tomo_m = re.search(r'\btomo\s*(?:n[°ºo\.]*\s*)?[:#-]?\s*([IVXLCDM0-9A-Za-z\-]{1,12})', text, re.IGNORECASE)
        folio_m = re.search(r'\bfolio\s*(?:n[°ºo\.]*\s*)?[:#-]?\s*([0-9A-Za-z\-]{1,12})', text, re.IGNORECASE)
        libro_m = re.search(r'\blibro\s*(?:de\s+[a-záéíóúñ\s]{2,20})?(?:n[°ºo\.]*\s*)?[:#-]?\s*([IVXLCDM0-9A-Za-z\-]{1,16})', text, re.IGNORECASE)
        acta_m = re.search(r'\bacta\s*(?:de\s+grado\s*)?(?:n[°ºo\.]*\s*)?[:#-]?\s*([0-9A-Za-z\-/]{1,16})', text, re.IGNORECASE)
        return {
            "tomo": tomo_m.group(1).strip() if tomo_m else None,
            "folio": folio_m.group(1).strip() if folio_m else None,
            "libro": libro_m.group(1).strip() if libro_m else None,
            "numero_acta": acta_m.group(1).strip() if acta_m else None
        }

    @classmethod
    def extract_all(cls, text: str) -> Dict[str, Any]:
        """Extrae el conjunto completo de metadatos académicos de forma neutral."""
        reg = cls.extract_registro_universitario(text)
        return {
            "institucion": cls.extract_institution(text),
            "titular": cls.extract_titular(text),
            "titulo_conferido": cls.extract_degree(text),
            "facultad": cls.extract_faculty(text),
            "fecha_expedicion": cls.extract_date(text),
            "cedula": cls.extract_cedula(text),
            "tomo": reg["tomo"],
            "folio": reg["folio"],
            "libro": reg["libro"],
            "numero_acta": reg["numero_acta"]
        }


class USMOcrService:
    """
    Motor Híbrido de Reconocimiento Óptico de Caracteres y Visión Local.
    Funciona al 100% sin API key en servidor local y en despliegue serverless (Vercel).
    """

    @classmethod
    def check_tesseract_available(cls) -> bool:
        """Verifica si el binario de Tesseract y pytesseract están disponibles."""
        if pytesseract is None:
            return False
        try:
            pytesseract.get_tesseract_version()
            return True
        except Exception:
            return False

    @classmethod
    def check_fraktur_available(cls) -> bool:
        """Verifica si el paquete de idioma 'frk' (Fraktur) está instalado en Tesseract."""
        if pytesseract is None:
            return False
        try:
            langs = pytesseract.get_languages(config="")
            return "frk" in langs
        except Exception as e:
            logger.debug(f"No se pudo consultar idiomas de Tesseract: {e}")
            return False

    @classmethod
    def extract_pdf_text_bytes(cls, pdf_bytes: bytes) -> str:
        """
        Extrae texto nativo de documentos PDF en memoria sin requerir API key.
        Orden: PyMuPDF (fitz) -> pypdf (puro Python, compatible con Vercel) -> descompresión zlib de streams.
        """
        if not pdf_bytes:
            return ""
        extracted = ""
        # 1. PyMuPDF (fitz) si está instalado
        try:
            import fitz
            doc = fitz.open(stream=pdf_bytes, filetype="pdf")
            try:
                for page in doc:
                    extracted += (page.get_text() or "") + "\n"
            finally:
                doc.close()
            if len(extracted.strip()) >= 12:
                return extracted.strip()
        except Exception as e_fitz:
            logger.debug(f"PyMuPDF no disponible o sin texto: {e_fitz}")

        # 2. pypdf (puro Python, ligero y compatible con Vercel Serverless)
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
            for page in reader.pages:
                extracted += (page.extract_text() or "") + "\n"
            if len(extracted.strip()) >= 12:
                return extracted.strip()
        except Exception as e_pypdf:
            logger.debug(f"pypdf aviso: {e_pypdf}")

        # 3. Fallback puro Python: descomprimir streams FlateDecode con zlib y leer operadores Tj/TJ
        try:
            pieces = []
            for m in re.finditer(rb'stream\r?\n(.*?)\r?\nendstream', pdf_bytes, re.DOTALL):
                raw_stream = m.group(1)
                decompressed = None
                for wbits in (zlib.MAX_WBITS, -zlib.MAX_WBITS):
                    try:
                        decompressed = zlib.decompress(raw_stream, wbits)
                        break
                    except Exception:
                        continue
                data = decompressed if decompressed is not None else raw_stream
                try:
                    txt = data.decode("latin-1", errors="ignore")
                except Exception:
                    continue
                for tj in re.finditer(r'\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|\'|")', txt):
                    s = tj.group(1).replace(r'\(', '(').replace(r'\)', ')').replace(r'\\', '\\').strip()
                    if s:
                        pieces.append(s)
                for arr in re.finditer(r'\[(.*?)\]\s*TJ', txt, re.DOTALL):
                    inner_parts = [p.replace(r'\(', '(').replace(r'\)', ')') for p in re.findall(r'\(([^()\\]*(?:\\.[^()\\]*)*)\)', arr.group(1))]
                    if inner_parts:
                        pieces.append("".join(inner_parts))
            fallback_txt = " ".join(pieces).strip()
            if len(fallback_txt) > len(extracted.strip()):
                return fallback_txt
        except Exception as e_zlib:
            logger.debug(f"zlib PDF fallback aviso: {e_zlib}")

        return extracted.strip()

    @classmethod
    def extract_pdf_first_image_bytes(cls, pdf_bytes: bytes) -> Optional[bytes]:
        """
        Para PDFs escaneados sin capa de texto: rasteriza página 1 con fitz o extrae la
        imagen embebida más grande mediante pypdf para procesarla en el navegador con Tesseract.js.
        """
        if not pdf_bytes:
            return None
        try:
            import fitz
            doc = fitz.open(stream=pdf_bytes, filetype="pdf")
            try:
                if len(doc) > 0:
                    pix = doc[0].get_pixmap(dpi=240)
                    return pix.tobytes("png")
            finally:
                doc.close()
        except Exception:
            pass

        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
            if len(reader.pages) > 0:
                images = list(getattr(reader.pages[0], "images", []))
                if images:
                    largest = max(images, key=lambda im: len(im.data or b""))
                    if largest.data:
                        if Image is not None:
                            pil_img = Image.open(io.BytesIO(largest.data)).convert("RGB")
                            out = io.BytesIO()
                            pil_img.save(out, format="JPEG", quality=92)
                            return out.getvalue()
                        return largest.data
        except Exception as e_img:
            logger.debug(f"No se pudo extraer imagen embebida del PDF vía pypdf: {e_img}")

        # Fallback directo: localizar stream JPEG embebido (FFD8 ... FFD9) dentro de PDFs escaneados
        try:
            best_jpg = b""
            start = 0
            while True:
                idx_s = pdf_bytes.find(b"\xff\xd8\xff", start)
                if idx_s == -1:
                    break
                idx_e = pdf_bytes.find(b"\xff\xd9", idx_s + 3)
                if idx_e == -1:
                    break
                cand = pdf_bytes[idx_s : idx_e + 2]
                if len(cand) > len(best_jpg) and len(cand) > 4096:
                    best_jpg = cand
                start = idx_e + 2
            if best_jpg:
                return best_jpg
        except Exception:
            pass
        return None

    @classmethod
    def extract_with_tesseract(cls, image_cv: np.ndarray) -> Dict[str, Any]:
        """
        Extracción mediante Tesseract con doble pase espacial.
        Si la instalación local de Tesseract no está disponible, no colapsa el servicio.
        """
        try:
            preprocessor = USMDocumentPreprocessor()
            header_raw, body_raw = preprocessor.segment_zones(image_cv)

            header_clean = preprocessor.preprocess_for_gothic(header_raw)
            body_clean = preprocessor.preprocess_for_gothic(body_raw)

            try:
                available_langs = pytesseract.get_languages()
            except Exception:
                available_langs = ['eng']

            has_spa = "spa" in available_langs
            has_frk = "frk" in available_langs

            header_langs = []
            if has_frk: header_langs.append("frk")
            if has_spa: header_langs.append("spa")
            header_langs.append("eng")
            header_lang = "+".join(header_langs)

            body_lang = "spa+eng" if has_spa else "eng"

            config_header = f"--psm 6 -l {header_lang}"
            config_body = f"--psm 4 -l {body_lang}"

            header_text = ""
            try:
                header_text = pytesseract.image_to_string(header_clean, config=config_header)
            except Exception:
                try:
                    header_text = pytesseract.image_to_string(header_clean, config=f"-l {body_lang}")
                except Exception:
                    header_text = ""

            body_text = ""
            try:
                body_text = pytesseract.image_to_string(body_clean, config=config_body)
            except Exception:
                try:
                    body_text = pytesseract.image_to_string(body_clean, config=f"-l {body_lang}")
                except Exception:
                    body_text = ""

            full_text = f"{header_text}\n{body_text}".strip()

            # Si el texto segmentado es breve, escaneo directo de la imagen completa
            if len(full_text) < 30:
                try:
                    gray_full = cv2.cvtColor(image_cv, cv2.COLOR_BGR2GRAY) if len(image_cv.shape) == 3 else image_cv
                    full_raw = pytesseract.image_to_string(gray_full, config=f"--psm 3 -l {body_lang}")
                    if len(full_raw.strip()) > len(full_text):
                        full_text = full_raw.strip()
                except Exception:
                    pass

            extracted_fields = AcademicDegreeNER.extract_all(full_text)

            # Pase 3 (ROI Central CLAHE suave sin binarización agresiva) si falta el nombre o la cédula
            if not extracted_fields.get("titular") or not extracted_fields.get("cedula"):
                try:
                    h_img, w_img = image_cv.shape[:2]
                    roi = image_cv[int(h_img * 0.16):int(h_img * 0.86), int(w_img * 0.04):int(w_img * 0.96)]
                    gray_roi = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY) if len(roi.shape) == 3 else roi.copy()
                    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
                    soft_roi = clahe.apply(gray_roi)
                    roi_text = pytesseract.image_to_string(soft_roi, config=f"--psm 6 -l {body_lang}").strip()
                    if roi_text:
                        full_text = f"{full_text}\n{roi_text}".strip()
                        roi_fields = AcademicDegreeNER.extract_all(roi_text)
                        for k_f, v_f in roi_fields.items():
                            if v_f and not extracted_fields.get(k_f):
                                extracted_fields[k_f] = v_f
                        # Re-evaluar sobre el texto combinado por si el ancla quedó entre líneas
                        if not extracted_fields.get("titular") or not extracted_fields.get("cedula"):
                            merged_check = AcademicDegreeNER.extract_all(full_text)
                            for k_f in ("titular", "cedula"):
                                if merged_check.get(k_f) and not extracted_fields.get(k_f):
                                    extracted_fields[k_f] = merged_check[k_f]
                except Exception:
                    pass

            return {
                "engine": "tesseract_fraktur_hybrid" if has_frk else "tesseract_standard",
                "fraktur_enabled": has_frk,
                "header_text": header_text.strip(),
                "body_text": body_text.strip(),
                "full_text": full_text,
                "extracted_fields": extracted_fields
            }
        except Exception as e:
            logger.warning(f"Tesseract en servidor no disponible ({e}). Delegando a parser semántico.")
            return {
                "engine": "tesseract_pending_system_binary",
                "fraktur_enabled": False,
                "header_text": "",
                "body_text": "",
                "full_text": "",
                "extracted_fields": {}
            }

    @classmethod
    def extract_with_ollama_vision(cls, image_bytes: bytes, model: str = "llama3.2-vision:latest") -> Dict[str, Any]:
        """
        Extracción con Modelo de Visión Multimodal Local mediante Ollama.
        Procesa neutralmente cualquier pergamino o diploma académico.
        """
        if not ollama:
            raise RuntimeError("La librería 'ollama' de Python no está instalada.")

        prompt = (
            "Eres un perito forense de documentos universitarios. "
            "Analiza visualmente la imagen del diploma o título académico y extrae estrictamente un objeto JSON con los siguientes campos:\n"
            "{\n"
            '  "institucion": "Nombre exacto de la Universidad o Institución emisora que figura en el diploma",\n'
            '  "facultad": "Facultad o Escuela si está presente",\n'
            '  "titulo_conferido": "Nombre exacto del título conferido (ej: Licenciada en Derecho y Ciencias Políticas, Ingeniero en Sistemas)",\n'
            '  "titular": "Nombre y apellidos completos del graduando a quien se confiere",\n'
            '  "cedula": "Cédula de identidad si figura en el documento",\n'
            '  "fecha_expedicion": "Fecha de expedición o grado en formato DD/MM/YYYY",\n'
            '  "confianza_estimada": 0.98\n'
            "}\n"
            "IMPORTANTE: Devuelve ÚNICAMENTE el código JSON. No incluyas explicaciones, saludos ni bloques de markdown."
        )

        try:
            res = ollama.chat(
                model=model,
                messages=[{
                    "role": "user",
                    "content": prompt,
                    "images": [image_bytes]
                }],
                options={
                    "temperature": 0.05,
                    "top_p": 0.2
                }
            )

            raw_reply = res["message"]["content"].strip()
            cleaned_json_str = re.sub(r"^```json\s*|\s*```$", "", raw_reply, flags=re.MULTILINE).strip()

            try:
                parsed = json.loads(cleaned_json_str)
                return {
                    "engine": f"ollama_{model}",
                    "extracted_fields": parsed,
                    "raw_response": raw_reply
                }
            except json.JSONDecodeError:
                ner_fallback = AcademicDegreeNER.extract_all(raw_reply)
                return {
                    "engine": f"ollama_{model}_partial_json",
                    "extracted_fields": ner_fallback,
                    "raw_response": raw_reply
                }
        except Exception as e:
            logger.error(f"Error invocando Ollama local: {e}")
            raise e

    @staticmethod
    def rule_based_ner(raw_text: str) -> Dict[str, Any]:
        """Aplica el reconocedor semántico universal AcademicDegreeNER."""
        return AcademicDegreeNER.extract_all(raw_text)

    @staticmethod
    def format_for_frontend(data_fields: Dict[str, Any], raw_text: str = "", engine_name: str = "ocr_service", user_cedula: Optional[str] = None) -> Dict[str, Any]:
        """
        Adapta el resultado extraído al formato exacto del frontend OCRExtractor.jsx
        y expone la estructura normalizada del esquema objetivo de tesis.
        """
        titular = data_fields.get("titular") or data_fields.get("nombre_completo")
        ced_from_doc = data_fields.get("cedula")
        cedula = ced_from_doc or user_cedula
        institucion = data_fields.get("institucion") or data_fields.get("institucion_educativa") or None
        carrera = data_fields.get("titulo_conferido") or data_fields.get("carrera") or data_fields.get("mencion_carrera")
        fecha = data_fields.get("fecha_expedicion") or data_fields.get("fecha") or data_fields.get("fecha_emision")
        facultad = data_fields.get("facultad")

        fields = {
            "nombre_completo": {"value": titular, "confidence": 0.95 if titular else 0.0},
            "cedula": {"value": cedula, "confidence": 0.98 if ced_from_doc else (0.75 if cedula else 0.0)},
            "institucion": {"value": institucion, "confidence": 0.99 if institucion else 0.0},
            "facultad": {"value": facultad, "confidence": 0.92 if facultad else 0.0},
            "carrera": {"value": carrera, "confidence": 0.95 if carrera else 0.0},
            "fecha": {"value": fecha, "confidence": 0.90 if fecha else 0.0}
        }

        found_keys = sum(1 for k in ["nombre_completo", "institucion", "carrera", "fecha"] if fields[k]["value"])
        overall_conf = round(found_keys / 4.0, 2)
        if found_keys == 0:
            overall_conf = 0.0

        return {
            "success": True,
            "fields": fields,
            "data": data_fields,
            "registro_universitario": {
                "tomo": data_fields.get("tomo") or "",
                "folio": data_fields.get("folio") or "",
                "libro": data_fields.get("libro") or "",
                "numero_acta": data_fields.get("numero_acta") or ""
            },
            "overall_confidence": overall_conf,
            "raw_text_preview": (raw_text[:800] + ("..." if len(raw_text) > 800 else "")) if raw_text else f"Extracción procesada mediante {engine_name}.",
            "full_text": raw_text,
            "engine": engine_name
        }
