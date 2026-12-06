/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 01
 * DATOS: ZONA DE ESTUDIO Y ELECCIÓN DEL SENSOR
 *
 * Embalse de Giribaile (río Guadalimar, Jaén), periodo 2017–2025.
 * Base: Clase 1 (exploración de colecciones) y sesion_2b.js (bloque 1, zona JRC).
 *
 * Genera las cifras de la diapositiva 2 (Datos) y el mapa de la portada:
 *   - superficie máxima histórica del vaso según JRC (2281 ha) y comprobación
 *     de que el AOI no corta el embalse
 *   - nº de escenas Sentinel-2 L1C y L2A por año (en 2017: 57 frente a 46)
 *   - capas 0 y 3: captura de la portada (figuras/01_portada_situacion_gee.png)
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
// Polígono que engloba el vaso a embalse lleno, desde la presa (oeste) hasta
// las colas del Guadalimar (este). EL MISMO EN TODOS LOS SCRIPTS (01–05).
var aoi = ee.Geometry.Polygon([[
  [-3.5300, 38.0600], [-3.3493, 38.0600], [-3.3493, 38.1450], [-3.5300, 38.1450], [-3.5300, 38.0600]
]]);
var INICIO = '2017-01-01';
var FIN    = '2026-01-01';            // fin exclusivo: incluye todo 2025
var ANIOS  = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
var SUPERFICIE_OFICIAL_HA = 2493;     // superficie a máximo nivel normal (MITECO)

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. ZONA DEL EMBALSE A PARTIR DE JRC GLOBAL SURFACE WATER ==============
// max_extent = píxeles que han tenido agua alguna vez (1984–2021).
// Es la zona de análisis de todos los scripts (como en sesion_2b.js).
var zona = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('max_extent')
  .clip(aoi).selfMask().rename('zona');
var HA   = ee.Image.pixelArea().divide(1e4);
Map.addLayer(zona, {palette: ['00ffff']}, '1a. Extensión máxima histórica (zona de análisis)');

print('1. Superficie máxima histórica JRC en el AOI (ha):', zona.multiply(HA).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: 30, maxPixels: 1e10
}).get('zona'));
print('1. Superficie oficial a máximo nivel normal (ha):', SUPERFICIE_OFICIAL_HA);

// Comprobación del AOI: agua JRC en una franja de 60 m junto al borde.
// Solo debería aparecer el cauce del Guadalimar (entrada y salida del AOI);
// si sale mucho más, el rectángulo corta el embalse y hay que ampliarlo.
var franjaBorde = aoi.difference(aoi.buffer(-60, 1), 1);
Map.addLayer(ee.Image().paint(franjaBorde, 0, 1), {palette: ['ff0000']}, '1b. Franja de 60 m del borde', false);
print('1. Agua JRC en la franja del borde (ha; debe ser casi 0):', zona.multiply(HA).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: franjaBorde, scale: 30, maxPixels: 1e10
}).get('zona'));

// ===== 2. ESCENAS SENTINEL-2 L1C FRENTE A L2A POR AÑO ========================
var S2TOA = ee.ImageCollection('COPERNICUS/S2_HARMONIZED');      // L1C
var S2SR  = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');   // L2A
var colL1C = S2TOA.filterBounds(aoi).filterDate(INICIO, FIN);
var colL2A = S2SR.filterBounds(aoi).filterDate(INICIO, FIN);

var porAnio = ee.FeatureCollection(ee.List(ANIOS).map(function (a) {
  var filtro = ee.Filter.calendarRange(a, a, 'year');
  return ee.Feature(null, {
    anio: a,
    escenas_L1C: colL1C.filter(filtro).size(),
    escenas_L2A: colL2A.filter(filtro).size()
  });
}));
print('2. Escenas por año (L1C y L2A):', porAnio);
print(ui.Chart.feature.byFeature({
  features: porAnio, xProperty: 'anio', yProperties: ['escenas_L1C', 'escenas_L2A']
}).setChartType('ColumnChart').setOptions({
  title: '2. Escenas Sentinel-2 por año sobre Giribaile: L1C frente a L2A',
  vAxis: {title: 'nº de escenas'}, hAxis: {title: 'año', format: '####'},
  colors: ['1f78b4', 'ff7f00']
}));
// DECISIÓN DE SENSOR: en 2017 L2A tiene menos escenas que L1C, así que una serie
// con L2A no sería homogénea. Se usa L1C en todo el periodo (como en
// sesion_3_2b.js): el MNDWI separa el agua igual de bien con reflectancia TOA.

// ===== 3. IMAGEN DE EJEMPLO (mapa de la portada) =============================
var ejemplo = ee.Image(colL1C.filterDate('2023-07-01', '2023-09-01')
  .sort('CLOUDY_PIXEL_PERCENTAGE').first());
print('3. Fecha de la imagen de ejemplo:', ee.Date(ejemplo.get('system:time_start')).format('YYYY-MM-dd'));
Map.addLayer(ejemplo.divide(10000).clip(aoi), {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4},
  '3. Ejemplo verano 2023 (B8-B11-B4, agua en negro)');
