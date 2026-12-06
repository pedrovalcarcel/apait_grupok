/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 04
 * RESULTADOS: COMPARACIÓN DE LOS DOS MÍNIMOS, DESGLOSE POR TRAMOS Y
 * FRECUENCIA DE AGUA
 *
 * Embalse de Giribaile (río Guadalimar, Jaén), periodo 2017–2025.
 * Base: sesion_2b.js (bloques 6 y 7), sesion_2d.js (limpieza),
 *       sesion_3_1.js (superficies agrupadas) y sesion_3_4.js (mapa final).
 *
 * Las tres fechas salen de la consola de analisis/analisis_serie.py:
 *   FECHA_MAXIMO     fecha de máxima superficie de 2017–2025
 *   FECHA_MIN_1820   fecha de mínima superficie de 2018–2020
 *   FECHA_MIN_2224   fecha de mínima superficie de 2022–2024
 *
 * Es el script del vídeo (diapositiva 5):
 *   - superficie con limpieza en las tres fechas (1362, 670 y 516 ha)
 *   - mapa de comparación de los dos mínimos (516, 692 y 154 ha) con leyenda
 *     (captura: figuras/05_video_minimos_gee.png)
 *   - superficie descubierta por tramos de 2 km desde la presa
 *   - mapa de frecuencia de agua (pedido en el enunciado del grupo K)
 *   - exportación del mapa de comparación en EPSG:25830
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-3.5300, 38.0600], [-3.3493, 38.0600], [-3.3493, 38.1450], [-3.5300, 38.1450], [-3.5300, 38.0600]
]]);
var PRESA = ee.Geometry.Point([-3.5115, 38.0929]);
var INICIO = '2017-01-01';
var FIN    = '2026-01-01';
var ESCALA = 20;
var UMBRAL_MNDWI = 0.156;   // mediana de Otsu de 9 finales de verano (script 02, bloque 4)
var MIN_PIXELES = 25;            // 25 píxeles de 20 m = 1 ha
var TRAMO_M = 2000;              // tramos de 2 km de distancia a la presa
var SUPERFICIE_OFICIAL_HA = 2493;
var FECHA_MAXIMO   = '2019-05-04';   // consola de analisis/analisis_serie.py
var FECHA_MIN_1820 = '2020-10-15';   // consola de analisis/analisis_serie.py
var FECHA_MIN_2224 = '2022-10-05';   // consola de analisis/analisis_serie.py

if (FECHA_MAXIMO === 'AAAA-MM-DD') {
  throw new Error('Rellenad FECHA_MAXIMO, FECHA_MIN_1820 y FECHA_MIN_2224 con las fechas que imprime analisis/analisis_serie.py');
}

Map.centerObject(aoi, 12);

// ===== 1. ZONA, COLECCIÓN Y MOSAICOS DIARIOS ================================
var zona = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('max_extent')
  .clip(aoi).selfMask().rename('zona');

var S2TOA = ee.ImageCollection('COPERNICUS/S2_HARMONIZED');      // L1C
var CS    = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];
var s2col = S2TOA.filterBounds(aoi).filterDate(INICIO, FIN)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70));
var cscol = CS.filterBounds(aoi).filterDate(INICIO, FIN);

function imagenDia(fecha) {
  var f = ee.Date.parse('YYYY-MM-dd', fecha);
  var s2 = s2col.filterDate(f, f.advance(1, 'day')).mosaic();
  var cs = cscol.filterDate(f, f.advance(1, 'day')).mosaic();
  return s2.select(BANDAS).divide(10000)
    .updateMask(cs.select('cs_cdf').gte(0.60))
    .clip(aoi)
    .set('system:time_start', f.millis())
    .set('fecha', fecha);
}

// ===== 2. AGUA LIMPIA EN UNA FECHA (umbral + limpieza de sesion_2d.js) =======
// Devuelve 1 = agua, 0 = no agua, enmascarado donde no hay dato (nube)
function aguaLimpia(fecha) {
  var img = imagenDia(fecha);
  var valido = img.select('B11').mask().gt(0);
  var bruta = img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .updateMask(zona).unmask(0).clip(aoi);
  var moda = bruta.focalMode({radius: 1, kernelType: 'square', units: 'pixels'});
  var tam  = moda.selfMask().connectedPixelCount({maxSize: 100, eightConnected: true});
  return moda.updateMask(tam.gte(MIN_PIXELES)).unmask(0)
    .updateMask(valido).updateMask(zona).rename('agua');
}

var aguaMax = aguaLimpia(FECHA_MAXIMO);
var agua18  = aguaLimpia(FECHA_MIN_1820);
var agua22  = aguaLimpia(FECHA_MIN_2224);

// ===== 3. SUPERFICIES (sesion_3_1.js) =======================================
var HA = ee.Image.pixelArea().divide(1e4).rename('ha');
function haAgua(m) {
  return ee.Number(m.selfMask().multiply(HA).rename('ha').reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
  }).get('ha')).round();
}
var tablaFechas = ee.FeatureCollection([
  ee.Feature(null, {caso: 'Máximo 2017–2025', fecha: FECHA_MAXIMO,   ha: haAgua(aguaMax)}),
  ee.Feature(null, {caso: 'Mínimo 2018–2020', fecha: FECHA_MIN_1820, ha: haAgua(agua18)}),
  ee.Feature(null, {caso: 'Mínimo 2022–2024', fecha: FECHA_MIN_2224, ha: haAgua(agua22)})
]).map(function (f) {
  return f.set('pct_superficie_oficial',
    ee.Number(f.get('ha')).divide(SUPERFICIE_OFICIAL_HA).multiply(100));
});
print('3. Superficie de agua en las fechas clave (con limpieza):', tablaFechas);

// ===== 4. ZONAS AL DESCUBIERTO EN CADA MÍNIMO ================================
// Respecto al máximo: 1 = agua en los dos mínimos, 2 = descubierto solo en
// 2022–2024, 3 = descubierto en los dos mínimos, 4 = descubierto solo en 2018–2020
var d18 = aguaMax.and(agua18.not());
var d22 = aguaMax.and(agua22.not());
var categorias = ee.Image(0)
  .where(aguaMax, 1)
  .where(d22.and(d18.not()), 2)
  .where(d22.and(d18), 3)
  .where(d18.and(d22.not()), 4)
  .updateMask(aguaMax.mask()).updateMask(agua18.mask()).updateMask(agua22.mask())
  .rename('categoria').toByte();

var PALETA_CAT  = ['ffffff', '08306b', 'e31a1c', 'fd8d3c', 'fecc5c'];
var NOMBRES_CAT = ['', 'Agua en los dos mínimos', 'Descubierto solo en 2022–2024',
                   'Descubierto en los dos mínimos', 'Descubierto solo en 2018–2020'];
Map.addLayer(categorias.selfMask(), {min: 0, max: 4, palette: PALETA_CAT}, '4. Comparación de los dos mínimos');

function areaPorClase(imgClases, banda, nombres) {
  var grupos = HA.addBands(imgClases.select(banda)).reduceRegion({
    reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'clase'}),
    geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
  }).get('groups');
  return ee.FeatureCollection(ee.List(grupos).map(function (g) {
    g = ee.Dictionary(g);
    var clase = ee.Number(g.get('clase'));
    return ee.Feature(null, {
      clase: clase, nombre: ee.List(nombres).get(clase), ha: ee.Number(g.get('sum')).round()
    });
  }));
}
var haCat = areaPorClase(categorias.selfMask(), 'categoria', NOMBRES_CAT);
print('4. Hectáreas por categoría:', haCat);

// ===== 5. DESGLOSE POR TRAMOS DE DISTANCIA A LA PRESA (sesion_3_1.js) =========
// ¿El agua se retira sobre todo en las colas? Superficie descubierta en cada
// mínimo por tramos de 2 km de distancia (en línea recta) a la presa.
var distancia = ee.FeatureCollection([ee.Feature(PRESA)]).distance(40000);
var tramo = distancia.divide(TRAMO_M).floor().multiply(TRAMO_M / 1000).toInt().rename('tramo');

var gruposTramo = ee.List(HA.multiply(d18.unmask(0)).rename('d18')
  .addBands(HA.multiply(d22.unmask(0)).rename('d22'))
  .addBands(tramo)
  .updateMask(zona)
  .reduceRegion({
    reducer: ee.Reducer.sum().repeat(2).group({groupField: 2, groupName: 'tramo'}),
    geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
  }).get('groups'));
var porTramo = ee.FeatureCollection(gruposTramo.map(function (g) {
  g = ee.Dictionary(g);
  var s = ee.List(g.get('sum'));
  var km = ee.Number(g.get('tramo'));
  return ee.Feature(null, {
    tramo: km.format('%d').cat('–').cat(km.add(TRAMO_M / 1000).format('%d')).cat(' km'),
    km_inicio: km,
    ha_descubiertas_1820: ee.Number(s.get(0)).round(),
    ha_descubiertas_2224: ee.Number(s.get(1)).round()
  });
})).sort('km_inicio');
print('5. Superficie descubierta por tramo de distancia a la presa:', porTramo);
print(ui.Chart.feature.byFeature({
  features: porTramo, xProperty: 'tramo',
  yProperties: ['ha_descubiertas_1820', 'ha_descubiertas_2224']
}).setChartType('ColumnChart').setOptions({
  title: '5. Superficie descubierta respecto al máximo, por distancia a la presa (ha)',
  vAxis: {title: 'ha'},
  hAxis: {title: 'distancia a la presa', slantedText: true, slantedTextAngle: 45},
  colors: ['fecc5c', 'e31a1c'],
  series: {0: {labelInLegend: 'Mínimo 2018–2020 (' + FECHA_MIN_1820 + ')'},
           1: {labelInLegend: 'Mínimo 2022–2024 (' + FECHA_MIN_2224 + ')'}},
  legend: {position: 'top'}
}));

// ===== 6. FRECUENCIA DE AGUA POR PERIODO (sesion_2b.js, bloque 7) =============
function frecuencia(ini, fin) {
  return s2col.filterDate(ini, fin).linkCollection(CS, ['cs_cdf']).map(function (img) {
    return img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
      .updateMask(img.select('cs_cdf').gte(0.60));
  }).mean().multiply(100).updateMask(zona).clip(aoi).rename('frecuencia');
}
var frecTotal = frecuencia(INICIO, FIN);
var frec1820  = frecuencia('2018-01-01', '2021-01-01');
var frec2224  = frecuencia('2022-01-01', '2025-01-01');
var visFrec = {min: 0, max: 100, palette: ['ffffcc', '41b6c4', '081d58']};
Map.addLayer(frecTotal, visFrec, '6a. Frecuencia de agua 2017–2025 (%)', false);
Map.addLayer(frec2224.subtract(frec1820),
  {min: -60, max: 60, palette: ['b2182b', 'f7f7f7', '2166ac']},
  '6b. Diferencia de frecuencia 2022–24 menos 2018–20 (rojo = menos agua)', false);

// ===== 7. MAPA FINAL Y LEYENDA (sesion_3_4.js) ===============================
Map.setOptions('SATELLITE');
Map.addLayer(ee.Image().paint(PRESA.buffer(150), 0, 3), {palette: ['000000']}, '7. Presa');

var leyenda = ui.Panel({style: {position: 'bottom-left', padding: '8px 12px'}});
leyenda.add(ui.Label('Giribaile: comparación de mínimos', {fontWeight: 'bold', margin: '0 0 6px 0'}));
NOMBRES_CAT.slice(1).forEach(function (nombre, i) {
  leyenda.add(ui.Panel([
    ui.Label('', {backgroundColor: '#' + PALETA_CAT[i + 1], padding: '8px', margin: '0 6px 4px 0'}),
    ui.Label(nombre, {margin: '0 0 4px 0'})
  ], ui.Panel.Layout.flow('horizontal')));
});
leyenda.add(ui.Label('Sentinel-2 L1C · MNDWI · máximo ' + FECHA_MAXIMO,
  {fontSize: '11px', color: '555555'}));
Map.add(leyenda);

// ===== 8. EXPORTACIÓN DEL MAPA (EPSG:25830, ETRS89 / UTM 30N) ================
var CRS = 'EPSG:25830';
Export.image.toDrive({
  image: categorias, description: 'giribaile_categorias_minimos', folder: 'APAIT_GrupoK',
  region: aoi, scale: ESCALA, crs: CRS, maxPixels: 1e10
});
print('8. Exportación preparada: pestaña Tasks → Run.');
