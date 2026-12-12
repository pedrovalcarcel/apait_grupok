# APAIT · Proyecto GEE · Grupo K

**Embalse de Giribaile (río Guadalimar, Jaén), 2017–2025**

> **Pregunta:** ¿fue 2018–2020 un periodo de niveles bajos en Giribaile, y cómo se compara con la sequía de 2022–2024 en la cuenca del Guadalquivir?

Algoritmos de Procesado y Análisis de Imágenes. Aplicación a la Teledetección (APAIT) · Grado en Ingeniería Informática, UPM · curso 2026–2027. Los scripts siguen la estructura de los de clase ([upm-classes/APAIT_2026](https://github.com/upm-classes/APAIT_2026)), sobre todo `sesion_2b.js`.

Autores: Pablo Álvarez Avendaño · Javier Ustáriz García · Pedro Valcárcel Montiel  

## Respuesta en tres cifras

| | Fecha | Superficie (Sentinel-2) | Volumen (MITECO) |
| --- | --- | --- | --- |
| Máximo 2017–2025 | 04/05/2019 | 1367 ha (55 % de 2493 ha) |213 hm³ (29/05/2018) |
| Mínimo 2018–2020 | 15/10/2020 | 674 ha | 75 hm³ (20/10/2020) |
| Mínimo 2022–2024 | 05/10/2022 | 517 ha (−23 %) | 60 hm³ (13/09/2022, −20 %) |

- **2018–2020 no fue un periodo bajo entero:** 2018 es el año más alto de la serie; el nivel bajo llega en la segunda mitad de 2019 y en 2020.
- **La sequía de 2022–2024 fue más intensa:** el mínimo de 2022 tiene un 23 % menos de superficie y un 20 % menos de volumen que el de 2020. En 2022 se secaron además 154 ha de la cubeta norte, a 6–8 km de la presa.
- **No son dos sequías aisladas, sino una bajada continua de 2019 a 2023:** el embalse no pasó del 45 % de su capacidad en todo el periodo.

## Método

Sentinel-2 L1C + Cloud Score+ → mosaico de cada día → MNDWI = (B3 − B11) / (B3 + B11) dentro de la extensión máxima histórica de JRC → agua si MNDWI > 0,156 (mediana del umbral de Otsu de 9 finales de verano) → hectáreas por fecha, solo con fechas con más del 95 % de la zona sin nubes → mapas de los mínimos y de frecuencia de agua → validación con puntos fotointerpretados, JRC mensual y volúmenes oficiales del MITECO. Todo el trabajo se hace en Google Earth Engine: las tablas intermedias se guardan como assets y el análisis de la serie y las gráficas salen de `06_analisis.js`.

## Estructura

```
scripts/   6 scripts de Google Earth Engine (se ejecutan en el Code Editor, en orden)
datos/     copias en CSV de las tablas y de los puntos, y los volúmenes oficiales del MITECO
figuras/   las imágenes de la presentación (gráficas y capturas de GEE), numeradas por diapositiva
```

## Cómo reproducirlo

Todo se ejecuta en el [Code Editor](https://code.earthengine.google.com/): se pega cada script y se pulsa **Run**. Las exportaciones se lanzan en la pestaña **Tasks**.

| Paso | Qué ejecutar | Qué da |
| --- | --- | --- |
| 0 | Subir `datos/volumen_oficial.csv` como asset de tabla (Assets → NEW → CSV file) | Asset `giribaile_volumen_oficial` |
| 1 | `scripts/01_datos.js` | Zona JRC (2281 ha) y comprobación del AOI; escenas L1C y L2A por año |
| 2 | `scripts/02_umbral.js` + Tasks | Histograma y Otsu frente al umbral 0; Otsu de cada año, su mediana (0,156) y la gráfica de la diapositiva 3 → `datos/giribaile_umbrales_otsu.csv` |
| 3 | `scripts/03_serie.js` + Tasks | Superficie de agua de los 491 días con imagen → asset `giribaile_serie_agua` |
| 4 | `scripts/05_validacion.js` + Tasks | Matriz de confusión, acuerdo con JRC, Random Forest → asset `giribaile_jrc_mensual` |
| 5 | `scripts/06_analisis.js` | Filtrado de la serie, fechas clave, comparación con el MITECO y con JRC, y las gráficas de las diapositivas 2, 4 y 6 |
| 6 | `scripts/04_resultados.js` | Comparación de los dos mínimos, tramos, frecuencia de agua; GeoTIFF en EPSG:25830 (mapa de la diapositiva 5) |

El 05 se ejecuta antes que el 06 porque el 06 lee la serie de JRC que exporta el 05. El umbral (0,156) y las fechas clave ya están escritos en los scripts 03, 04 y 05: solo hay que actualizarlos si se cambia el AOI o el periodo. El umbral sale del script 02 y las fechas, de la consola de `06_analisis.js`.

Las gráficas se descargan desde la consola con el botón ↗ (pestaña nueva) → **Download PNG**, con la ventana del navegador maximizada.

## Qué hace cada script

| Script | Consola | Capas del mapa | Exporta |
| --- | --- | --- | --- |
| `01_datos.js` | Superficie JRC frente a la oficial; agua JRC en la franja del borde; escenas L1C y L2A por año | 0 AOI · 1a Zona de análisis · 1b Franja del borde · 3 Imagen de ejemplo de verano de 2023 | |
| `02_umbral.js` | Histograma y Otsu de la fecha de ejemplo; Otsu de cada año, mediana y gráfica con la mediana | 3a Imagen de ejemplo · 3b MNDWI · 3c Comparación umbral 0 / Otsu | `giribaile_umbrales_otsu` (CSV) |
| `03_serie.js` | Escenas, días y superficie de la zona | | `giribaile_serie_agua` (asset) |
| `04_resultados.js` | Superficie con limpieza en las tres fechas; ha por categoría; ha por tramo y su gráfica | 4 Comparación de los dos mínimos · 6a Frecuencia de agua 2017–2025 · 6b Diferencia de frecuencia · 7 Presa (+ leyenda) | `giribaile_categorias_minimos` (GeoTIFF) |
| `05_validacion.js` | Matriz, exactitudes, kappa; ha de acuerdo con JRC; Random Forest | 1 Imagen de validación · 3 Errores · 5 Acuerdo con JRC | `giribaile_jrc_mensual` (asset) |
| `06_analisis.js` | Días válidos y atípicos; fechas clave y −23 %; mínimos oficiales, r y recta con el volumen; comparación con JRC | | |

### Por qué hay un asset intermedio

La serie tiene 491 fechas. Calcularla y analizarla en el mismo script obliga a GEE a recalcular todas las imágenes cada vez y suele superar el tiempo límite. Por eso `03_serie.js` y `05_validacion.js` guardan sus tablas como assets, y `06_analisis.js` trabaja sobre ellas en segundos.

## Figuras de la presentación

Cada archivo de `figuras/` es una imagen de la presentación, y su número es el de la diapositiva. Todas salen de GEE.

| Diapositiva | Archivo | Origen |
| --- | --- | --- |
| 1 | `01_portada_situacion_gee.png` | Captura de `01_datos.js`, capas 0 y 3 |
| 2 | `02_datos_fechas_validas.png` | Gráfica de `06_analisis.js`: días con imagen y con > 95 % sin nubes |
| 3 | `03_metodo_otsu.png` | Gráfica de `02_umbral.js`, bloque 4: Otsu de cada año y mediana |
| 4 | `04_resultados_serie.png` | Gráfica de `06_analisis.js`: serie de superficie |
| 5 | `05_video_minimos_gee.png` | Captura de `04_resultados.js`, capa 4, recortada sin la leyenda (que se rehace en la diapositiva) |
| 6 | `06_validacion_volumen.png` | Gráfica de `06_analisis.js`: superficie frente a volumen |

## Cifras de la presentación

| Cifra | Diapositiva | Script |
| --- | --- | --- |
| 57 escenas L1C y 46 L2A en 2017; 2281 ha de zona JRC | 2 | `01_datos.js` |
| 388 de 491 días con > 95 % sin nubes | 2 | `06_analisis.js` |
| Umbral 0,156; Otsu estable en 6 de 9 años | 3 | `02_umbral.js` |
| 1367, 674 y 517 ha; −23 % | 4 | `06_analisis.js` |
| 516, 692 y 154 ha; diferencia a 6–8 km de la presa | 5 | `04_resultados.js` |
| Matriz, 94,2 %, kappa 0,88, Random Forest 96,2 % | 6 | `05_validacion.js` |
| r = 0,99 con el volumen; r = 0,986 con JRC | 6 | `06_analisis.js` |
| −20 % de volumen; < 45 % de capacidad | 7 | `06_analisis.js` (mínimos oficiales) y `datos/volumen_oficial.csv` |

## Datos (`datos/`)

| Archivo | De dónde sale | Columnas |
| --- | --- | --- |
| `volumen_oficial.csv` | MITECO, BD-Embalses (ver Fuentes). Se sube como asset en el paso 0 | fecha, hm3, capacidad_hm3 |
| `giribaile_umbrales_otsu.csv` | `02_umbral.js` | anio, fecha, umbral_otsu, ha_umbral_0, ha_umbral_otsu |
| `giribaile_serie_agua.csv` | Copia del asset `giribaile_serie_agua` | fecha, ha_agua, ha_valida, fraccion_valida |
| `giribaile_jrc_mensual.csv` | Copia del asset `giribaile_jrc_mensual` | mes, ha_agua_jrc, ha_observada_jrc |
| `giribaile_puntos_validacion.geojson` | Copia del asset de puntos de validación | clase (referencia), pred (mapa) |

## Parámetros

| Parámetro | Valor | Por qué |
| --- | --- | --- |
| AOI | Rectángulo [-3.530, 38.060] – [-3.3493, 38.145] | Contiene toda la extensión máxima JRC: solo 2 ha de agua en la franja de 60 m del borde (el cauce a la entrada y bajo la presa) |
| Zona de análisis | `JRC/GSW1_4/GlobalSurfaceWater`, `max_extent` | Evita contar balsas y charcas ajenas al embalse |
| Sensor | `COPERNICUS/S2_HARMONIZED` (L1C) | En 2017 hay 57 escenas L1C y 46 L2A: L1C es el único nivel completo en todo el periodo |
| Nubes | Cloud Score+ `cs_cdf` ≥ 0,60 | La máscara de las sesiones de clase (`sesion_2b.js`) |
| Fechas válidas | > 95 % de la zona sin nubes | Método común; quedan 388 de 491 días (y 387 tras quitar 1 atípico) |
| Índice | MNDWI | Separa agua de suelo y vegetación (Xu, 2006) |
| Umbral | MNDWI > 0,156 | Mediana de Otsu en una fecha de agosto–septiembre de cada año. Otsu es estable en 6 de 9 años; en 2018, 2020 y 2025 el histograma no es bimodal y se desvía. Frente al umbral 0, la superficie cambia un 2–3 % |
| Escala | 20 m | Resolución de B11; las colas son estrechas |
| Limpieza (solo mapas del script 04) | Moda 3×3 y grupos < 25 píxeles (1 ha) | Cambia menos del 1 % (1362 frente a 1367 ha en el máximo), así que la serie va sin ella |
| Atípicos | Fechas a más del 15 % de la mediana de las fechas válidas a ±22,5 días | Nubes o calima no enmascaradas (solo el 18/07/2025) |
| Exportación | EPSG:25830 (ETRS89 / UTM 30N) | Sistema oficial de la España peninsular |

## Validación

- **Puntos fotointerpretados:** 104 sobre la imagen del 05/10/2022, con muchos en orillas y barro. Matriz (filas = referencia, columnas = mapa; seco / agua): [[52, 2], [4, 46]]. Exactitud global 94,2 %, kappa 0,88; agua: productor 92 %, usuario 95,8 %. Los 6 errores están en la orilla (píxeles mezcla de 20 m).
- **JRC GSW mensual (Landsat):** en octubre de 2020, 665 ha de agua en los dos mapas, 54 ha solo en JRC y 5 solo en el nuestro. Serie 2017–2021: 37 meses comparables, r = 0,986; nuestro mapa queda 43 ha por debajo de media.
- **Volumen oficial (MITECO):** r = 0,990 entre superficie y volumen en 387 fechas.
- **Random Forest** (100 árboles; B2, B3, B4, B8, B11, B12, MNDWI y NDWI; 70 % de los puntos para entrenar y 26 para probar): 96,2 %, igual que el umbral con los mismos puntos. Su variable más importante es el MNDWI. Se mantiene el umbral: no necesita entrenamiento y se aplica igual a toda la serie.

## Assets

Todos están compartidos en lectura («Anyone can read»), así que los scripts funcionan desde cualquier cuenta.

| Asset | Ruta | Lo crea | Lo usa |
| --- | --- | --- | --- |
| Puntos de validación | `users/pablo2005casvi/giribaile_puntos_validacion` | Fotointerpretación sobre la imagen del 05/10/2022 | `05_validacion.js` (`ASSET_PUNTOS`) |
| Serie de superficie | `users/pablo2005casvi/giribaile_serie_agua` | `03_serie.js` | `06_analisis.js` |
| Serie mensual de JRC | `users/pablo2005casvi/giribaile_jrc_mensual` | `05_validacion.js` | `06_analisis.js` |
| Volúmenes oficiales | `users/pablo2005casvi/giribaile_volumen_oficial` | Subida de `datos/volumen_oficial.csv` | `06_analisis.js` |

Para reproducirlo desde otra cuenta no hay que crear ni cambiar nada: los scripts 05 y 06 leen estos assets directamente. Las exportaciones `toAsset` de `03_serie.js` y `05_validacion.js` solo sirven para crearlos la primera vez; si se lanzan desde otra cuenta, la tarea falla porque no se puede escribir en `users/pablo2005casvi/` y los assets ya existen. No afecta a ningún resultado. Para regenerarlos en una cuenta propia, basta con cambiar `pablo2005casvi` por el usuario de esa cuenta en el `assetId` de los scripts 03 y 05 y en las rutas de `06_analisis.js`, y subir `datos/volumen_oficial.csv` como asset (paso 0).

Las exportaciones `toDrive` de `02_umbral.js` y `04_resultados.js` se guardan en el Google Drive de quien las lance, en una carpeta `APAIT_GrupoK` que GEE crea si no existe.

## Limitaciones

- En la orilla, los píxeles de 20 m mezclan agua y tierra: el mapa subestima un poco el agua (también frente a JRC).
- La superficie no equivale al volumen: con el embalse bajo, la superficie cae más deprisa.
- JRC mensual solo llega hasta 2021.
- Los volúmenes del Boletín Hidrológico son provisionales.

## Fuentes

- Sentinel-2: Copernicus / ESA, vía Google Earth Engine.
- Cloud Score+: Pasquarella, V. J. et al. (2023). Cloud Score+: Detecting clouds and cloud shadows in Landsat and Sentinel-2 imagery. *CVPR Workshops (EarthVision)*.
- JRC Global Surface Water v1.4: Pekel et al. (2016), *Nature* 540, 418–422.
- Superficie (2493 ha) y capacidad del embalse: MITECO, Inventario de Presas y Embalses.
- Volúmenes semanales: MITECO, Boletín Hidrológico, base de datos BD-Embalses (tabla «T_Datos Embalses 1988-2026», datos provisionales), descargada el 03/12/2026 de https://www.miteco.gob.es/es/agua/temas/evaluacion-de-los-recursos-hidricos/boletin-hidrologico.html. La capacidad oficial pasa de 475 a 491 hm³ el 04/10/2022.
- Xu, H. (2006). Modification of normalised difference water index (NDWI). *International Journal of Remote Sensing* 27(14), 3025–3033.
- Otsu, N. (1979). A threshold selection method from gray-level histograms. *IEEE Transactions on Systems, Man, and Cybernetics* 9(1), 62–66.
