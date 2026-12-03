"""
APAIT · Proyecto GEE · Grupo K · Figuras

Dibuja las gráficas de la presentación (APAIT_GrupoK.pdf) tal cual se usan en
ella: formato 16:9, letra grande (≥ 36 px al tamaño en que se muestran), sin
títulos (los pone la diapositiva) y con sensor y fechas en el propio gráfico.
El número de cada archivo es el de su diapositiva.

Uso (desde la raíz del repositorio):
  python analisis/figuras.py
Genera:
  figuras/02_datos_fechas_validas.png    diapositiva 2
  figuras/03_metodo_otsu.png             diapositiva 3
  figuras/04_resultados_serie.png        diapositiva 4
  figuras/06_validacion_volumen.png      diapositiva 6
Las capturas de GEE de las diapositivas 1 y 5 están en figuras/ con el sufijo _gee.
"""

import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analisis_serie import serie_filtrada  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / "datos"
OUT = RAIZ / "figuras"

TINTA, SUAVE, AZUL, NARANJA, ROJO = "#10243B", "#4A5568", "#1F6FB2", "#E8853D", "#C2410C"
FONDO = "#FBFAF7"
PX = 100  # 1 pulgada = 100 px de la diapositiva; letra de 26 pt = 36 px
plt.rcParams.update({
    "font.size": 26, "axes.labelsize": 26, "xtick.labelsize": 26, "ytick.labelsize": 26,
    "legend.fontsize": 26, "axes.edgecolor": SUAVE, "axes.labelcolor": TINTA,
    "xtick.color": TINTA, "ytick.color": TINTA, "figure.facecolor": FONDO, "axes.facecolor": FONDO,
    "axes.spines.top": False, "axes.spines.right": False, "font.family": "DejaVu Sans",
})


def guardar(fig, nombre):
    fig.savefig(OUT / nombre, dpi=200, facecolor=FONDO)
    plt.close(fig)


def fechas_validas():
    df = pd.read_csv(DATOS / "giribaile_serie_agua.csv", parse_dates=["fecha"])
    df["anio"] = df.fecha.dt.year
    todas = df.groupby("anio").size()
    validas = df[df.fraccion_valida > 0.95].groupby("anio").size().reindex(todas.index, fill_value=0)
    fig, ax = plt.subplots(figsize=(1100 / PX, 560 / PX))
    x = np.arange(len(todas))
    ax.bar(x, todas.values, 0.75, color="#C9D6E2", label="días con imagen")
    ax.bar(x, validas.values, 0.75, color=AZUL, label="> 95 % sin nubes")
    ax.set_xticks(x, [f"’{str(a)[2:]}" for a in todas.index])
    ax.set_ylabel("días")
    ax.set_ylim(0, 88)
    ax.legend(frameon=False, loc="upper left", ncol=2)
    ax.set_xlabel("Sentinel-2 L1C, 2017–2025", color=SUAVE)
    fig.tight_layout()
    guardar(fig, "02_datos_fechas_validas.png")


def otsu():
    u = pd.read_csv(DATOS / "giribaile_umbrales_otsu.csv")
    fig, ax = plt.subplots(figsize=(1080 / PX, 560 / PX))
    col = [AZUL if v > 0.15 else "#B8C2CC" for v in u.umbral_otsu]
    ax.bar([f"’{str(a)[2:]}" for a in u.anio], u.umbral_otsu, color=col, width=0.75)
    ax.axhline(0.156, ls="--", color=ROJO, lw=3)
    ax.text(8.45, 0.168, "mediana 0,156", color=ROJO, ha="right", va="bottom")
    ax.axhline(0, color=TINTA, lw=1)
    ax.set_ylabel("umbral de Otsu (MNDWI)")
    ax.set_ylim(-0.08, 0.24)
    ax.set_xlabel("Sentinel-2 L1C, agosto de cada año", color=SUAVE)
    fig.tight_layout()
    guardar(fig, "03_metodo_otsu.png")


def serie():
    s = serie_filtrada()[2]
    fig, ax = plt.subplots(figsize=(1664 / PX, 500 / PX))
    for ini, fin, c, txt in [("2018-01-01", "2020-12-31", "#FCE7B2", "2018–2020"),
                             ("2022-01-01", "2024-12-31", "#F9D0C4", "2022–2024")]:
        ax.axvspan(pd.Timestamp(ini), pd.Timestamp(fin), color=c, alpha=0.8, lw=0)
        ax.text(pd.Timestamp(ini) + (pd.Timestamp(fin) - pd.Timestamp(ini)) / 2, 1500, txt,
                ha="center", va="bottom", color=TINTA, fontweight="bold")
    ax.plot(s.fecha, s.ha_agua, color=AZUL, lw=3)
    for f, v in [("2020-10-15", 674), ("2022-10-05", 517)]:
        ax.plot(pd.Timestamp(f), v, "o", ms=14, color=ROJO)
    ax.set_ylim(0, 1650)
    ax.set_ylabel("ha de agua")
    ax.xaxis.set_major_locator(mdates.YearLocator())
    ax.xaxis.set_major_formatter(mdates.DateFormatter("’%y"))
    ax.text(1, 0.04, "Sentinel-2 L1C · MNDWI > 0,156 · 387 fechas", transform=ax.transAxes,
            ha="right", color=SUAVE)
    fig.tight_layout()
    guardar(fig, "04_resultados_serie.png")


def dispersion():
    s = serie_filtrada()[2].sort_values("fecha")
    v = pd.read_csv(DATOS / "volumen_oficial.csv", parse_dates=["fecha"]).sort_values("fecha")
    u = pd.merge_asof(s, v, on="fecha", direction="nearest", tolerance=pd.Timedelta("4D")).dropna(subset=["hm3"])
    r = np.corrcoef(u.ha_agua, u.hm3)[0, 1]
    fig, ax = plt.subplots(figsize=(760 / PX, 600 / PX))
    ax.scatter(u.hm3, u.ha_agua, s=40, color=AZUL, alpha=0.6, lw=0)
    p, o = np.polyfit(u.hm3, u.ha_agua, 1)
    xs = np.linspace(u.hm3.min(), u.hm3.max(), 10)
    ax.plot(xs, p * xs + o, "--", color=ROJO, lw=3)
    ax.text(0.04, 0.92, f"r = {r:.2f}".replace(".", ","), transform=ax.transAxes, color=ROJO,
            fontsize=36, fontweight="bold", va="top")
    ax.set_xlabel("volumen MITECO (hm³)")
    ax.set_ylabel("ha (Sentinel-2)")
    fig.tight_layout()
    guardar(fig, "06_validacion_volumen.png")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    fechas_validas()
    otsu()
    serie()
    dispersion()


if __name__ == "__main__":
    main()
