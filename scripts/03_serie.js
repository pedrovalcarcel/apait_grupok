/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 03
 * SERIE TEMPORAL DE SUPERFICIE DE AGUA 2017–2025
 *
 * Embalse de Giribaile (río Guadalimar, Jaén).
 * Base: sesion_2b.js (bloques 1, 2, 4 y 8), adaptado a 9 años.
 *
 * Exporta la serie como asset (users/pablo2005casvi/giribaile_serie_agua),
 * que analiza scripts/06_analisis.js (máximo, mínimos de 2018–2020 y de
 * 2022–2024, relación con el volumen y gráficas 02, 04 y 06).
 * Con 9 años no se dibuja en la consola: se exporta (pestaña Tasks → Run).
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-3.5300, 38.0600], [-3.3493, 38.0600], [-3.3493, 38.1450], [-3.5300, 38.1450], [-3.5300, 38.0600]
]]);
var INICIO = '2017-01-01';
var FIN    = '2026-01-01';
// 20 m y no 30 m: en las colas la lámina es estrecha (enunciado del grupo K).
// tileScale y exportación compensan el coste.
var ESCALA_SERIE = 20;
var UMBRAL_MNDWI = 0.156;   // mediana de Otsu de 9 finales de verano (script 02, bloque 4)

// ===== 1. ZONA DEL EMBALSE (JRC max_extent) ==================================
var zona = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('max_extent')
  .clip(aoi).selfMask().rename('zona');

// ===== 2. COLECCIÓN Y MOSAICOS DIARIOS (sesion_2b.js) ========================
var S2TOA = ee.ImageCollection('COPERNICUS/S2_HARMONIZED');      // L1C (ver script 01)
var CS    = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];

var s2col = S2TOA.filterBounds(aoi).filterDate(INICIO, FIN)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70));
var cscol = CS.filterBounds(aoi).filterDate(INICIO, FIN);
print('2. Nº de escenas Sentinel-2 L1C (< 70 % nubes):', s2col.size());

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
function fechas(coleccion) {
  return coleccion.aggregate_array('system:time_start')
    .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
    .distinct();
}
var dias = fechas(s2col).filter(ee.Filter.inList('item', fechas(cscol)));
print('2. Días con Sentinel-2 y Cloud Score+ (mosaicos diarios):', dias.length());

var porDia = ee.ImageCollection.fromImages(dias.map(imagenDia));

// ===== 3. SUPERFICIE DE AGUA Y FRACCIÓN VÁLIDA POR FECHA =====================
var zonaHa = ee.Number(zona.gt(0).multiply(ee.Image.pixelArea()).divide(1e4).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_SERIE, maxPixels: 1e10
}).get('zona'));
print('3. Superficie de la zona de análisis (ha):', zonaHa);

function superficieAgua(img) {
  var ha = ee.Image.pixelArea().divide(1e4);
  var agua = img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .multiply(ha).rename('agua');
  var valido = img.select('B3').mask().gt(0).multiply(ha).rename('valido');
  var suma = agua.addBands(valido).updateMask(zona).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_SERIE,
    maxPixels: 1e10, tileScale: 4
  });
  return ee.Feature(null, {
    'system:time_start': img.get('system:time_start'),
    fecha: img.get('fecha'),
    ha_agua: suma.get('agua'),
    ha_valida: suma.get('valido'),
    fraccion_valida: ee.Number(suma.get('valido')).divide(zonaHa)
  });
}

var serieTodas = ee.FeatureCollection(porDia.map(superficieAgua));

// ===== 4. EXPORTAR LA SERIE ==================================================
// Se exportan TODAS las fechas con su fracción válida: el filtro del 95 % se
// aplica en 06_analisis.js y así queda documentado cuántas fechas descarta.
// Se exporta como asset para que 06_analisis.js la lea sin salir de GEE.
Export.table.toAsset({
  // Un asset no admite filas sin geometría: se les pone el punto de la presa
  collection: serieTodas.select(['fecha', 'ha_agua', 'ha_valida', 'fraccion_valida'])
    .map(function (f) { return f.setGeometry(ee.Geometry.Point([-3.5115, 38.0929])); }),
  description: 'giribaile_serie_agua',
  assetId: 'users/pablo2005casvi/giribaile_serie_agua'
});
print('4. Exportación preparada: pestaña Tasks → Run. Queda como asset para 06_analisis.js.');
