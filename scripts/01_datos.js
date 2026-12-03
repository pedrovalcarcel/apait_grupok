/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 01
 * DATOS: ZONA DE ESTUDIO, SENSOR Y DISPONIBILIDAD DE IMÁGENES
 *
 * Embalse de Giribaile (río Guadalimar, Jaén), periodo 2017–2025.
 * Base: Clase 1 (exploración de colecciones) y sesion_2b.js (bloque 1, zona JRC).
 *
 * Genera las cifras de la diapositiva 2 (Datos):
 *   - superficie máxima histórica del vaso según JRC frente a la oficial
 *   - nº de escenas Sentinel-2 L1C y L2A por año y nubosidad media
 *   - nº de días con imagen y con máscara Cloud Score+ por año
 *   - teselas y órbitas que cubren el embalse
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
// Polígono que engloba el vaso a embalse lleno, desde la presa (oeste) hasta
// las colas del Guadalimar (este). EL MISMO EN TODOS LOS SCRIPTS (01–05).
var aoi = ee.Geometry.Polygon([[
  [-3.5300, 38.0600], [-3.3493, 38.0600], [-3.3493, 38.1450], [-3.5300, 38.1450], [-3.5300, 38.0600]
]]);
// Presa de Giribaile (MITECO, Inventario de Presas y Embalses)
var PRESA = ee.Geometry.Point([-3.5115, 38.0929]);
var INICIO = '2017-01-01';
var FIN    = '2026-01-01';            // fin exclusivo: incluye todo 2025
var ANIOS  = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
var SUPERFICIE_OFICIAL_HA = 2493;     // superficie a máximo nivel normal (MITECO)

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');
Map.addLayer(PRESA, {color: 'red'}, '0b. Presa');

// ===== 1. ZONA DEL EMBALSE A PARTIR DE JRC GLOBAL SURFACE WATER ==============
// max_extent = píxeles que han tenido agua alguna vez (1984–2021).
// Es la zona de análisis de todos los scripts (como en sesion_2b.js).
var gsw    = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var extMax = gsw.select('max_extent').clip(aoi);
var zona   = extMax.selfMask().rename('zona');
var HA     = ee.Image.pixelArea().divide(1e4);

Map.addLayer(gsw.select('occurrence').clip(aoi),
  {min: 0, max: 100, palette: ['ffffff', '99d8ff', '0000ff']}, '1a. Ocurrencia de agua JRC (%)', false);
Map.addLayer(zona, {palette: ['00ffff']}, '1b. Extensión máxima histórica (zona de análisis)');

var haZona = zona.multiply(HA).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: 30, maxPixels: 1e10
}).get('zona');
print('1. Superficie máxima histórica JRC en el AOI (ha):', haZona);
print('1. Superficie oficial a máximo nivel normal (ha):', SUPERFICIE_OFICIAL_HA);

// Comprobación del AOI: agua JRC en una franja de 60 m junto al borde.
// Solo debería aparecer el cauce del Guadalimar (entrada y salida del AOI);
// si sale mucho más, el rectángulo corta el embalse y hay que ampliarlo.
var franjaBorde = aoi.difference(aoi.buffer(-60, 1), 1);
Map.addLayer(ee.Image().paint(franjaBorde, 0, 1), {palette: ['ff0000']}, '1c. Franja de 60 m del borde', false);
print('1. Agua JRC en la franja del borde (ha; debe ser casi 0):',
  zona.multiply(HA).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: franjaBorde, scale: 30, maxPixels: 1e10
  }).get('zona'));

// ===== 2. COLECCIONES: SENTINEL-2 L1C FRENTE A L2A ===========================
var S2TOA = ee.ImageCollection('COPERNICUS/S2_HARMONIZED');      // L1C
var S2SR  = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');   // L2A
var CS    = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');

var colL1C = S2TOA.filterBounds(aoi).filterDate(INICIO, FIN);
var colL2A = S2SR.filterBounds(aoi).filterDate(INICIO, FIN);
var colCS  = CS.filterBounds(aoi).filterDate(INICIO, FIN);
print('2. Escenas L1C 2017–2025:', colL1C.size());
print('2. Escenas L2A 2017–2025:', colL2A.size());

// Días distintos con imagen (solo metadatos, como en sesion_2b.js)
function fechas(coleccion) {
  return coleccion.aggregate_array('system:time_start')
    .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
    .distinct();
}

// Tabla por año: escenas, nubosidad media y días utilizables (con Cloud Score+)
var porAnio = ee.FeatureCollection(ee.List(ANIOS).map(function (a) {
  var filtro = ee.Filter.calendarRange(a, a, 'year');
  var l1c = colL1C.filter(filtro);
  var l2a = colL2A.filter(filtro);
  var diasL1C = fechas(l1c);
  var diasCS  = fechas(colCS.filter(filtro));
  return ee.Feature(null, {
    anio: a,
    escenas_L1C: l1c.size(),
    escenas_L2A: l2a.size(),
    nubosidad_media_L1C: l1c.aggregate_mean('CLOUDY_PIXEL_PERCENTAGE'),
    dias_L1C: diasL1C.length(),
    dias_L1C_con_CS: diasL1C.filter(ee.Filter.inList('item', diasCS)).length()
  });
}));
print('2. Disponibilidad por año:', porAnio);

print(ui.Chart.feature.byFeature({
  features: porAnio, xProperty: 'anio', yProperties: ['escenas_L1C', 'escenas_L2A']
}).setChartType('ColumnChart').setOptions({
  title: '2. Escenas Sentinel-2 por año sobre Giribaile: L1C frente a L2A',
  vAxis: {title: 'nº de escenas'}, hAxis: {title: 'año', format: '####'},
  colors: ['1f78b4', 'ff7f00']
}));

// DECISIÓN DE SENSOR: si L2A tiene menos escenas que L1C en 2017–2018, una serie
// con L2A no sería homogénea. Se usa L1C en todo el periodo (como en
// sesion_3_2b.js): el MNDWI separa el agua igual de bien con reflectancia TOA.

// ===== 3. NUBOSIDAD DE CADA ESCENA ===========================================
print(ui.Chart.feature.byFeature({
  features: colL1C, xProperty: 'system:time_start', yProperties: ['CLOUDY_PIXEL_PERCENTAGE']
}).setChartType('ScatterChart').setOptions({
  title: '3. Nubosidad por escena L1C (%), 2017–2025',
  vAxis: {title: '% nubes en la escena'}, pointSize: 2, legend: {position: 'none'}
}));

// ===== 4. TESELAS Y ÓRBITAS =================================================
// Si el embalse cae entre dos teselas, cada escena lo cubre a medias: por eso
// la serie (script 03) une en un mosaico todo lo adquirido el mismo día.
print('4. Teselas MGRS:', colL1C.aggregate_array('MGRS_TILE').distinct());
print('4. Órbitas relativas:', colL1C.aggregate_array('SENSING_ORBIT_NUMBER').distinct());
Map.addLayer(ee.FeatureCollection(colL1C.filterDate('2023-08-01', '2023-08-15')
  .map(function (img) { return ee.Feature(img.geometry()); })),
  {color: 'white'}, '4. Huellas de las escenas (agosto 2023)', false);

// ===== 5. UNA IMAGEN DE EJEMPLO =============================================
var visRGB  = {bands: ['B4', 'B3', 'B2'], min: 0, max: 0.3};
var visAgua = {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4};   // agua en negro
var ejemplo = ee.Image(colL1C.filterDate('2023-07-01', '2023-09-01')
  .sort('CLOUDY_PIXEL_PERCENTAGE').first()).divide(10000).clip(aoi);
print('5. Fecha de la imagen de ejemplo:',
  ee.Date(colL1C.filterDate('2023-07-01', '2023-09-01')
    .sort('CLOUDY_PIXEL_PERCENTAGE').first().get('system:time_start')).format('YYYY-MM-dd'));
Map.addLayer(ejemplo, visRGB,  '5a. Ejemplo verano 2023 (color verdadero)', false);
Map.addLayer(ejemplo, visAgua, '5b. Ejemplo verano 2023 (B8-B11-B4, agua en negro)');

// ===== 6. EXPORTAR LA TABLA DE DISPONIBILIDAD ================================
Export.table.toDrive({
  collection: porAnio, description: 'giribaile_disponibilidad', folder: 'APAIT_GrupoK',
  fileFormat: 'CSV',
  selectors: ['anio', 'escenas_L1C', 'escenas_L2A', 'nubosidad_media_L1C', 'dias_L1C', 'dias_L1C_con_CS']
});
