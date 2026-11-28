import sys
import os

api_dir = os.path.join(os.path.dirname(__file__), "api")
if api_dir not in sys.path:
    sys.path.insert(0, api_dir)

try:
    from api import app_flask, main
except ImportError:
    import app_flask  # type: ignore
    import main  # type: ignore

def test_endpoints():
    # 1. Probar microservicio app_flask
    client_micro = app_flask.app.test_client()
    res_health = client_micro.get("/api/health")
    print("MICROSERVICE HEALTH STATUS:", res_health.status_code)
    assert res_health.status_code == 200

    res_status = client_micro.get("/api/ocr/status")
    print("MICROSERVICE OCR STATUS:", res_status.status_code)
    assert res_status.status_code == 200

    # 2. Probar backend central main (Flask)
    client_main = main.app.test_client()
    res_main_root = client_main.get("/")
    assert res_main_root.status_code == 200

    res_main_stats = client_main.get("/api/stats")
    assert res_main_stats.status_code == 200

    res_main_carreras = client_main.get("/carreras")
    assert res_main_carreras.status_code == 200

    # 3. Probar extracción con texto de Diploma de Panamá (Caso Real Usuario)
    panama_text = """
    Universidad Católica Santa María La Antigua
    Facultad de Derecho y Ciencias Políticas
    Legalmente autorizada
    Confiere a
    Tatiana María Quesada Vargas
    el título de
    Licenciada en Derecho y Ciencias Políticas
    Por haber cumplido los requisitos establecidos
    Con todos los derechos, honores y privilegios de este Grado Académico
    En fe de lo cual se expide el presente diploma en Panamá, República de Panamá, el veinticinco de mayo de dos mil uno
    """

    res_ocr_panama = client_main.post("/ocr/extract", json={
        "raw_text": panama_text,
        "user_cedula": "V-28315101"
    })
    print("\nOCR PANAMA DIPLOMA STATUS:", res_ocr_panama.status_code)
    panama_data = res_ocr_panama.get_json()
    print("EXTRACTED FIELDS PANAMA:")
    for k, v in panama_data.get("fields", {}).items():
        print(f"  {k}: {v.get('value')} ({v.get('confidence')})")

    assert res_ocr_panama.status_code == 200
    fields_p = panama_data["fields"]
    assert "Santa María La Antigua" in fields_p["institucion"]["value"]
    assert "Tatiana María Quesada Vargas" in fields_p["nombre_completo"]["value"]
    assert "Licenciada en Derecho y Ciencias Políticas" in fields_p["carrera"]["value"]
    assert "25/05/2001" in fields_p["fecha"]["value"]

    # 4. Probar extracción con texto de Título USM (Venezuela)
    usm_text = """
    República Bolivariana de Venezuela
    Universidad Santa María
    Facultad de Ingeniería y Ciencias Aplicadas
    El Rector y el Secretario General hacen constar que
    MAURO DANIEL MAIESE FERREIRA
    Cédula de Identidad V-28.315.101
    ha cumplido con todos los requisitos para optar al título de
    INGENIERO EN SISTEMAS
    Dado en Caracas a los veinticuatro días del mes de octubre de dos mil veintiséis
    """

    res_ocr_usm = client_main.post("/ocr/extract", json={
        "raw_text": usm_text
    })
    print("\nOCR USM DIPLOMA STATUS:", res_ocr_usm.status_code)
    usm_data = res_ocr_usm.get_json()
    print("EXTRACTED FIELDS USM:")
    for k, v in usm_data.get("fields", {}).items():
        print(f"  {k}: {v.get('value')} ({v.get('confidence')})")

    assert res_ocr_usm.status_code == 200
    fields_u = usm_data["fields"]
    assert "Universidad Santa María" in fields_u["institucion"]["value"]
    assert "MAURO DANIEL MAIESE FERREIRA" in fields_u["nombre_completo"]["value"]
    assert "INGENIERO EN SISTEMAS" in fields_u["carrera"]["value"]
    assert "24/10/2026" in fields_u["fecha"]["value"]
    assert "V-28.315.101" in fields_u["cedula"]["value"]

    # 5. Probar Diploma ULA ("Hace saber: Que ...", fecha nacimiento vs expedición y flujo continuo)
    ula_text = """
    República Bolivariana de Venezuela
    Universidad de Los Andes
    El Rector de la Universidad de Los Andes
    Hace saber: Que CARLOS EDUARDO MÉNDEZ RIVAS, natural de Mérida, nacido el 03/01/2003, titular de la Cédula de Identidad V20797183, aspiró al Título de
    Licenciado en Educación
    Dado, firmado y sellado en Mérida, a los quince días del mes de julio del año dos mil veinticinco.
    """
    res_ocr_ula = client_main.post("/ocr/extract", json={"raw_text": ula_text})
    assert res_ocr_ula.status_code == 200
    ula_fields = res_ocr_ula.get_json()["fields"]
    print("\nEXTRACTED FIELDS ULA:", ula_fields)
    assert "Universidad de Los Andes" in ula_fields["institucion"]["value"]
    assert ula_fields["nombre_completo"]["value"] == "CARLOS EDUARDO MÉNDEZ RIVAS"
    assert "Licenciado en Educación" in ula_fields["carrera"]["value"]
    assert ula_fields["cedula"]["value"] == "V20797183"
    assert ula_fields["fecha"]["value"] == "15/07/2025"

    # 6. Probar que si un texto ilegible no contiene nombre, NUNCA se inventa un nombre falso
    noisy_no_name = "Universidad de Los Andes ... Licenciado en Educación ... ESTUDIOS INTERNACIONALES ... 03/01/2003"
    res_noisy = client_main.post("/ocr/extract", json={"raw_text": noisy_no_name})
    assert res_noisy.status_code == 200
    assert res_noisy.get_json()["fields"]["nombre_completo"]["value"] is None

    # 7. Probar casos complejos de Cédulas (sin V-, con espacios V - XX.XXX.XXX, errores ópticos O/l) y Nombres (multilínea, bordes, apóstrofes)
    ucv_multiline_text = """
    República Bolivariana de Venezuela
    Universidad Central de Venezuela
    Confiere el Título de
    LICENCIADO EN ESTUDIOS INTERNACIONALES
    a la ciudadana:
    | 1 GABRIELA SOFÍA D'ALESSANDRO PÉREZ-GÓMEZ |
    Titular de la Cédula de Identidad N° 28.315.101
    Dado en Caracas a los diez días del mes de noviembre de dos mil veinticinco
    """
    res_ucv = client_main.post("/ocr/extract", json={"raw_text": ucv_multiline_text})
    assert res_ucv.status_code == 200
    f_ucv = res_ucv.get_json()["fields"]
    assert f_ucv["nombre_completo"]["value"] == "GABRIELA SOFÍA D'ALESSANDRO PÉREZ-GÓMEZ", f_ucv["nombre_completo"]
    assert f_ucv["cedula"]["value"] == "V-28.315.101", f_ucv["cedula"]
    assert f_ucv["fecha"]["value"] == "10/11/2025", f_ucv["fecha"]

    ocr_typo_text = """
    Universidad de Carabobo
    Hago saber: Que MAUR0 DAN1EL FERREIRA
    C.I. Nro: V - 2O.797.l83
    optó al Título de Abogado
    """
    res_typo = client_main.post("/ocr/extract", json={"raw_text": ocr_typo_text})
    assert res_typo.status_code == 200
    f_typo = res_typo.get_json()["fields"]
    assert f_typo["nombre_completo"]["value"] == "MAURO DANIEL FERREIRA", f_typo["nombre_completo"]
    assert f_typo["cedula"]["value"] == "V-20.797.183", f_typo["cedula"]

    # 7B. Probar casos extremos reales: C.l. con puntos espaciados, U-23.916.908, Title Case con 0/1 ("Lu1s J0sé"),
    #     "Gonflere a" gótico corrupto con "Legalmente autorizada" arriba, y nombres con interletrado ancho
    ucv_med_corrupt = """
    N° 23. 916. 908
    República Bolivariana de Venezuela
    Universidad Central de Venezuela
    Legalmente autorizada
    Gonflere a
    Lu1s J0sé T0rres C0rrea 2
    el título de
    Médico Cirujano
    a los cuatro días del mes de diciembre de dos mil dieciocho
    """
    res_med = client_main.post("/ocr/extract", json={"raw_text": ucv_med_corrupt})
    assert res_med.status_code == 200
    f_med = res_med.get_json()["fields"]
    assert f_med["nombre_completo"]["value"] == "Luis José Torres Correa", f_med["nombre_completo"]
    assert f_med["cedula"]["value"] == "V-23.916.908", f_med["cedula"]
    assert f_med["fecha"]["value"] == "04/12/2018", f_med["fecha"]

    spaced_and_cl_text = """
    Universidad del Zulia
    Facultad de Ingeniería
    A U R A   E L E N A   M E N D O Z A   R U I Z
    C.l. U— 19. 4S6. 7B9
    el título de Ingeniero Civil
    """
    res_sp = client_main.post("/ocr/extract", json={"raw_text": spaced_and_cl_text})
    assert res_sp.status_code == 200
    f_sp = res_sp.get_json()["fields"]
    assert f_sp["nombre_completo"]["value"] == "AURA ELENA MENDOZA RUIZ", f_sp["nombre_completo"]
    assert f_sp["cedula"]["value"] == "V-19.456.789", f_sp["cedula"]

    prefix_trap_text = """
    Universidad Simón Bolívar
    Confiere a: Br. Ingrid Alejandra Quevedo Delgado
    Cédula: 24.512.890
    el título de Ingeniero Electrónico
    """
    res_pref = client_main.post("/ocr/extract", json={"raw_text": prefix_trap_text})
    assert res_pref.status_code == 200
    f_pref = res_pref.get_json()["fields"]
    assert f_pref["nombre_completo"]["value"] == "Ingrid Alejandra Quevedo Delgado", f_pref["nombre_completo"]
    assert f_pref["cedula"]["value"] == "V-24.512.890", f_pref["cedula"]

    # 8. Probar registro, verificación multi-llave (hash, pubHash, fileHash, solicitudCode) y prueba criptográfica ?v= (cold start)
    test_doc_hash = "0x99887766554433221100AABBCCDDEEFF99887766554433221100AABBCCDDEEFF"
    test_pub_hash = "0x11223344556677889900FFEEDDCCBBAA11223344556677889900FFEEDDCCBBAA"
    test_file_hash = "0xAABBCCDDEEFF00112233445566778899AABBCCDDEEFF00112233445566778899"
    res_reg = client_main.post("/blockchain/register", json={
        "hash": test_doc_hash,
        "pubHash": test_pub_hash,
        "fileHash": test_file_hash,
        "ownerName": "GABRIELA SOFÍA D'ALESSANDRO",
        "cedula": "V-28.315.101",
        "documentType": "Licenciado en Estudios Internacionales — UCV",
        "solicitudCode": "GTU-2026-UCV-7777",
        "pubCode": "PUB-2026-SAREN-7777"
    })
    assert res_reg.status_code == 200
    reg_json = res_reg.get_json()
    assert reg_json["success"] is True
    proof_token = reg_json.get("verificationProof")
    assert proof_token and "." in proof_token

    for lookup_key in (test_doc_hash, test_pub_hash, test_file_hash, "GTU-2026-UCV-7777", "PUB-2026-SAREN-7777"):
        v_res = client_main.get(f"/blockchain/verify/{lookup_key}")
        assert v_res.status_code == 200
        v_data = v_res.get_json()
        assert v_data["exists"] is True, f"Fallo verificando {lookup_key}: {v_data}"
        assert v_data["ownerName"] == "GABRIELA SOFÍA D'ALESSANDRO"

    # Verificar que el hash del laboratorio de efecto avalancha también existe
    avalanche_res = client_main.get(f"/blockchain/verify/0x{main.BASELINE_AVALANCHE_HASH}")
    assert avalanche_res.status_code == 200
    assert avalanche_res.get_json()["exists"] is True

    # Simular cold-start serverless (borrar de memoria y cache temporal) y verificar vía firma HMAC ?v=
    main._records_memory = [r for r in main._records_memory if r.get("hash") != test_doc_hash]
    main._save_records_cache()
    cold_res = client_main.get(f"/blockchain/verify/{test_doc_hash}?v={proof_token}")
    assert cold_res.status_code == 200
    cold_data = cold_res.get_json()
    assert cold_data["exists"] is True
    assert cold_data["ownerName"] == "GABRIELA SOFÍA D'ALESSANDRO"

    print("\n>>> TODOS LOS TESTS DE FLASK, OCR Y VERIFICACIÓN DE HASHES PASARON CON ÉXITO AL 100% <<<")

if __name__ == "__main__":
    test_endpoints()
