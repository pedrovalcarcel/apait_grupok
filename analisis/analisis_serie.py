"""
APAIT · Proyecto GEE · Grupo K · Análisis de la serie de Giribaile

Lee la tabla exportada por scripts/03_serie.js y, si existen, los volúmenes
oficiales y la serie mensual de JRC exportada por scripts/05_validacion.js.

No escribe ningún archivo: imprime en la consola las cifras de la
presentación (fechas clave para los scripts 04 y 05, resumen anual y
comparación con el MITECO y JRC). analisis/figuras.py usa su función
serie_filtrada() para dibujar las gráficas.

Uso (desde la raíz del repositorio):
  pip install -r analisis/requirements.txt
  python analisis/analisis_serie.py
"""

from pathlib import Path

import numpy as np
import pandas as pd

# ----------------------------------------------------------------------------
# Parámetros (los mismos que en los scripts de GEE)
# ----------------------------------------------------------------------------
RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / "datos"

CSV_SERIE = DATOS / "giribaile_serie_agua.csv"          # scripts/03_serie.js
CSV_VOLUMEN = DATOS / "volumen_oficial.csv"             # fecha, hm3, capacidad_hm3 (MITECO)
CSV_JRC = DATOS / "giribaile_jrc_mensual.csv"           # scripts/05_validacion.js

MIN_VALIDO = 0.95            # fracción mínima de la zona sin nubes (como en GEE)
VENTANA_ATIPICOS = "45D"     # mediana móvil centrada para detectar atípicos
TOL_ATIPICO = 0.15           # se descarta una fecha que se aleja > 15 % de la mediana móvil
SUPERFICIE_OFICIAL_HA = 2493  # MITECO, Inventario de Presas y Embalses (NMN)
CAPACIDAD_HM3 = 475.08        # MITECO, capacidad a NMN
PERIODOS = {
    "2018–2020": ("2018-01-01", "2020-12-31"),
    "2022–2024": ("2022-01-01", "2024-12-31"),
}
SENSOR = "Sentinel-2 L1C + Cloud Score+, MNDWI (umbral de Otsu)"


def leer_serie() -> pd.DataFrame:
    df = pd.read_csv(CSV_SERIE, parse_dates=["fecha"]).sort_values("fecha")
    df = df.dropna(subset=["ha_agua", "fraccion_valida"]).reset_index(drop=True)
    df["anio"] = df["fecha"].dt.year
    return df


def marcar_atipicos(validas: pd.DataFrame) -> pd.DataFrame:
    """Marca fechas que se alejan mucho de la mediana móvil (nubes residuales,
    calima, sombras). El nivel de un embalse cambia despacio: un salto aislado
    de más del 15 % en pocos días no es real."""
    s = validas.set_index("fecha")["ha_agua"]
    mediana = s.rolling(VENTANA_ATIPICOS, center=True, min_periods=3).median()
    desvio = (s - mediana).abs() / mediana
    validas = validas.copy()
    validas["mediana_movil"] = mediana.values
    validas["atipico"] = (desvio > TOL_ATIPICO).fillna(False).values
    return validas


def extremos(serie: pd.DataFrame) -> dict:
    res = {}
    fila = serie.loc[serie["ha_agua"].idxmax()]
    res["Máximo 2017–2025"] = fila
    for nombre, (ini, fin) in PERIODOS.items():
        sub = serie[(serie["fecha"] >= ini) & (serie["fecha"] <= fin)]
        if not sub.empty:
            res[f"Mínimo {nombre}"] = sub.loc[sub["ha_agua"].idxmin()]
    return res


def analisis_volumen(serie: pd.DataFrame, lineas: list) -> None:
    if not CSV_VOLUMEN.exists():
        lineas.append(f"\n[Sin {CSV_VOLUMEN.name}: no se compara con los volúmenes oficiales]")
        return
    vol = pd.read_csv(CSV_VOLUMEN, parse_dates=["fecha"]).sort_values("fecha")
    # Capacidad de cada fecha si viene en el CSV (el MITECO la cambió de 475 a 491 hm3)
    capacidad = vol["capacidad_hm3"] if "capacidad_hm3" in vol else CAPACIDAD_HM3
    vol["pct"] = vol["hm3"] / capacidad * 100
    union = pd.merge_asof(serie.sort_values("fecha"), vol, on="fecha",
                          direction="nearest", tolerance=pd.Timedelta("4D")).dropna(subset=["hm3"])
    lineas.append("\n== Comparación con los volúmenes oficiales ==")
    for nombre, (ini, fin) in PERIODOS.items():
        sub = vol[(vol["fecha"] >= ini) & (vol["fecha"] <= fin)]
        if not sub.empty:
            f = sub.loc[sub["hm3"].idxmin()]
            lineas.append(f"Mínimo oficial {nombre}: {f['fecha']:%Y-%m-%d} · {f['hm3']:.0f} hm3 "
                          f"({f['pct']:.1f} %)")
    if len(union) < 3:
        lineas.append("Menos de 3 fechas coinciden (±4 días) con la serie: sin regresión.")
        return
    r = np.corrcoef(union["ha_agua"], union["hm3"])[0, 1]
    pend, orden = np.polyfit(union["hm3"], union["ha_agua"], 1)
    lineas.append(f"Fechas emparejadas (±4 días): {len(union)}")
    lineas.append(f"Correlación superficie–volumen r = {r:.3f} (R² = {r * r:.3f})")
    lineas.append(f"Ajuste lineal: ha = {pend:.2f} · hm3 + {orden:.0f}")



def analisis_jrc(serie: pd.DataFrame, lineas: list) -> None:
    if not CSV_JRC.exists():
        lineas.append(f"\n[Sin {CSV_JRC.name}: no se compara con JRC mensual]")
        return
    jrc = pd.read_csv(CSV_JRC)
    jrc["fecha"] = pd.to_datetime(jrc["mes"] + "-15")
    # Solo meses con casi toda la zona observada por JRC
    obs_max = jrc["ha_observada_jrc"].max()
    jrc = jrc[jrc["ha_observada_jrc"] >= 0.95 * obs_max]
    mensual = serie.set_index("fecha")["ha_agua"].resample("MS").median()
    mensual.index = mensual.index + pd.Timedelta("14D")
    union = jrc.set_index("fecha").join(mensual.rename("ha_s2"), how="inner").dropna()
    lineas.append("\n== Comparación con JRC Global Surface Water mensual (2017–2021) ==")
    lineas.append(f"Meses comparables (JRC > 95 % observado y fecha S2 válida): {len(union)}")
    if len(union) >= 3:
        dif = (union["ha_s2"] - union["ha_agua_jrc"])
        lineas.append(f"Diferencia media S2 − JRC: {dif.mean():.0f} ha "
                      f"(media absoluta {dif.abs().mean():.0f} ha; "
                      f"r = {np.corrcoef(union['ha_s2'], union['ha_agua_jrc'])[0, 1]:.3f})")


def serie_filtrada():
    """Serie completa, fechas con > 95 % válido (con atípicos marcados) y serie usada."""
    df = leer_serie()
    validas = marcar_atipicos(df[df["fraccion_valida"] > MIN_VALIDO].reset_index(drop=True))
    serie = validas[~validas["atipico"]].reset_index(drop=True)
    return df, validas, serie


def main() -> None:
    df, validas, serie = serie_filtrada()

    anual = serie.groupby("anio")["ha_agua"].agg(["count", "min", "max", "mean"]).round(0)
    anual.insert(0, "dias_con_imagen", df.groupby("anio").size())
    anual = anual.rename(columns={"count": "fechas_validas", "min": "ha_min", "max": "ha_max",
                                  "mean": "ha_media"})

    ext = extremos(serie)
    lineas = [
        "RESUMEN · Embalse de Giribaile 2017–2025",
        SENSOR,
        f"Días con imagen: {len(df)} · con > {MIN_VALIDO:.0%} de la zona válida: {len(validas)} · "
        f"descartados por atípicos: {int(validas['atipico'].sum())} · usados: {len(serie)}",
        "",
        "== Fechas clave (copiadlas en scripts/04_resultados.js y 05_validacion.js) ==",
    ]
    claves = {"Máximo 2017–2025": "FECHA_MAXIMO", "Mínimo 2018–2020": "FECHA_MIN_1820",
              "Mínimo 2022–2024": "FECHA_MIN_2224"}
    for nombre, fila in ext.items():
        pct = fila["ha_agua"] / SUPERFICIE_OFICIAL_HA * 100
        lineas.append(f"{claves[nombre]:15s} = '{fila['fecha']:%Y-%m-%d}'   "
                      f"{nombre}: {fila['ha_agua']:.0f} ha ({pct:.1f} % de {SUPERFICIE_OFICIAL_HA} ha)")
    if "Mínimo 2018–2020" in ext and "Mínimo 2022–2024" in ext:
        a, b = ext["Mínimo 2018–2020"]["ha_agua"], ext["Mínimo 2022–2024"]["ha_agua"]
        lineas.append(f"Mínimo 2022–2024 respecto al de 2018–2020: {b - a:+.0f} ha ({(b / a - 1) * 100:+.1f} %)")
    lineas += ["", "== Resumen anual ==", anual.to_string()]

    analisis_volumen(serie, lineas)
    analisis_jrc(serie, lineas)

    print("\n".join(lineas))


if __name__ == "__main__":
    main()
