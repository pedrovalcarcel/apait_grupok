/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 05
 * VALIDACIÓN: PUNTOS FOTOINTERPRETADOS, MATRIZ DE CONFUSIÓN, COMPARACIÓN CON
 * JRC GLOBAL SURFACE WATER MENSUAL Y RANDOM FOREST (opcional)
 *
 * Embalse de Giribaile (río Guadalimar, Jaén), periodo 2017–2025.
 * Base: sesion_3_3.js.
 *
 * PUNTOS DE VALIDACIÓN
 * - Dibujad con las herramientas de geometría dos capas de puntos de tipo
 *   FeatureCollection llamadas exactamente "puntosAgua" y "puntosNoAgua"
 *   (30–50 por clase), fotointerpretados sobre la capa 1a (imagen de la fecha
 *   de validación) y DISTINTOS de los usados para ajustar el umbral.
 *   Poned puntos difíciles: orillas, colas estrechas, barro húmedo, charcas.
 * - Exportadlos con el bloque 6 y subidlos como asset compartido en lectura
 *   (ruta en el README): sin ellos la matriz no es reproducible.
 * - Si no existen, se genera una PSEUDO-REFERENCIA automática solo para que el
 *   script funcione: esa exactitud sale inflada y NO sirve para el proyecto.
 *
 * Genera las cifras de la diapositiva 5 (Validación).
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-3.5300, 38.0600], [-3.3493, 38.0600], [-3.3493, 38.1450], [-3.5300, 38.1450], [-3.5300, 38.0600]
]]);
var INICIO = '2017-01-01';
var FIN    = '2026-01-01';
var ESCALA = 20;
var UMBRAL_MNDWI = 0.156;   // mediana de Otsu de 9 finales de verano (script 02, bloque 4)
var MIN_PIXELES = 25;
var FECHA_VALIDACION = '2022-10-05';  // FECHA_MIN_2224 de la consola de analisis/analisis_serie.py
var FECHA_JRC        = '2020-10-15';  // FECHA_MIN_1820 (JRC mensual llega hasta 2021)
// Si habéis subido los puntos como asset, poned aquí su ruta (si no, dejad '')
var ASSET_PUNTOS = 'users/pablo2005casvi/giribaile_puntos_validacion';   // compartido en lectura
// Dónde guardar los puntos dibujados como asset (bloque 6)
var ASSET_DESTINO = 'users/pablo2005casvi/giribaile_puntos_validacion';   // CAMBIAR si hace falta

if (FECHA_VALIDACION === 'AAAA-MM-DD' || FECHA_JRC === 'AAAA-MM-DD') {
  throw new Error('Rellenad FECHA_VALIDACION y FECHA_JRC con las fechas que imprime analisis/analisis_serie.py');
}

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI', false);

// ===== 1. MAPA DE AGUA QUE SE VALIDA (misma cadena que 04) ===================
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
function aguaLimpia(img) {
  var valido = img.select('B11').mask().gt(0);
  var bruta = img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .updateMask(zona).unmask(0).clip(aoi);
  var moda = bruta.focalMode({radius: 1, kernelType: 'square', units: 'pixels'});
  var tam  = moda.selfMask().connectedPixelCount({maxSize: 100, eightConnected: true});
  return moda.updateMask(tam.gte(MIN_PIXELES)).unmask(0)
    .updateMask(valido).updateMask(zona).rename('pred');
}

var img  = imagenDia(FECHA_VALIDACION);
var pred = aguaLimpia(img);          // predicción 0/1 que se va a validar
var mndwi = img.normalizedDifference(['B3', 'B11']).rename('MNDWI');
Map.addLayer(img, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4},
  '1a. Imagen de validación ' + FECHA_VALIDACION + ' (agua en negro)');
Map.addLayer(img, {bands: ['B4', 'B3', 'B2'], min: 0, max: 0.3}, '1b. Color verdadero', false);
Map.addLayer(pred.selfMask(), {palette: ['0000ff']}, '1c. Agua según el mapa', false);
Map.addLayer(zona, {palette: ['00ffff'], opacity: 0.3}, '1d. Zona de análisis (JRC)', false);

// ===== 2. PUNTOS DE VALIDACIÓN ==============================================
var validacion;
if (ASSET_PUNTOS !== '') {
  validacion = ee.FeatureCollection(ASSET_PUNTOS);
  print('2. Validación con puntos del ASSET:', ASSET_PUNTOS);
} else if (typeof puntosAgua !== 'undefined' && typeof puntosNoAgua !== 'undefined') {
  validacion = ee.FeatureCollection(puntosAgua).map(function (f) { return f.set('clase', 1); })
    .merge(ee.FeatureCollection(puntosNoAgua).map(function (f) { return f.set('clase', 0); }));
  print('2. Validación con puntos DIBUJADOS (fotointerpretados).');
} else {
  // Pseudo-referencia: agua muy clara y suelo muy claro dentro de la zona
  var seguroAgua  = mndwi.gt(0.4);
  var seguroSuelo = mndwi.lt(-0.3);
  var claseRef = ee.Image(0).where(seguroAgua, 1).rename('clase').toInt()
    .updateMask(seguroAgua.or(seguroSuelo)).updateMask(zona).clip(aoi);
  validacion = claseRef.stratifiedSample({
    numPoints: 50, classBand: 'clase', region: aoi, scale: ESCALA,
    seed: 7, geometries: true, tileScale: 4
  });
  print('2. AVISO: validación con PSEUDO-REFERENCIA automática (NO sirve para el proyecto).');
}
print('2. Nº de puntos por clase (1 = agua, 0 = no agua):', validacion.aggregate_histogram('clase'));
Map.addLayer(validacion.filter(ee.Filter.eq('clase', 1)), {color: '00ffff'}, '2a. Referencia: agua');
Map.addLayer(validacion.filter(ee.Filter.eq('clase', 0)), {color: 'ffa500'}, '2b. Referencia: no agua');

// Puntos propuestos (muestreo estratificado sobre el mapa): guía para
// fotointerpretar, se revisan uno a uno con el Inspector
var candidatos = pred.stratifiedSample({
  numPoints: 40, classBand: 'pred', region: aoi, scale: ESCALA,
  seed: 42, geometries: true, tileScale: 4
});
Map.addLayer(candidatos, {color: 'ffff00'}, '2c. Puntos propuestos para fotointerpretar', false);

// ===== 3. VALOR PREDICHO EN CADA PUNTO ======================================
var muestras = pred.sampleRegions({
  collection: validacion, properties: ['clase'], scale: ESCALA, geometries: true, tileScale: 4
});
var iguales = ee.Filter.equals({leftField: 'clase', rightField: 'pred'});
Map.addLayer(muestras.filter(iguales),       {color: 'ffffff'}, '3a. Aciertos (blanco)');
Map.addLayer(muestras.filter(iguales.not()), {color: 'ff0000'}, '3b. Errores (rojo)');
print('3. Puntos con dato (los que caen en nube o fuera de la zona se pierden):', muestras.size());

// ===== 4. MATRIZ DE CONFUSIÓN Y MÉTRICAS ====================================
var matriz = muestras.errorMatrix('clase', 'pred');
print('4. Matriz de confusión (filas = referencia, columnas = mapa; 0 = no agua, 1 = agua):', matriz);
print('4. Exactitud global:', matriz.accuracy());
print('4. Kappa:', matriz.kappa());
print('4. Exactitud del productor por clase (1 − omisión):', matriz.producersAccuracy());
print('4. Exactitud del usuario por clase (1 − comisión):', matriz.consumersAccuracy());

// ===== 5. PRODUCTO DE REFERENCIA: JRC GLOBAL SURFACE WATER MENSUAL ===========
// water: 0 = sin dato, 1 = no agua, 2 = agua (30 m, Landsat). Hasta dic. 2021,
// así que se compara con el mínimo de 2018–2020.
var HA = ee.Image.pixelArea().divide(1e4);
var fJRC = ee.Date.parse('YYYY-MM-dd', FECHA_JRC);
var mesJRC = ee.Date.fromYMD(fJRC.get('year'), fJRC.get('month'), 1);   // primer día del mes
var jrcMes = ee.Image(ee.ImageCollection('JRC/GSW1_4/MonthlyHistory')
  .filterDate(mesJRC, mesJRC.advance(1, 'month')).first())
  .select('water').clip(aoi);
var ref = jrcMes.eq(2).updateMask(jrcMes.gt(0)).updateMask(zona).rename('ref');
var nuestro = aguaLimpia(imagenDia(FECHA_JRC));
Map.addLayer(ref.selfMask(), {palette: ['00ff00']}, '5a. Agua JRC mensual (' + FECHA_JRC.slice(0, 7) + ')', false);

// 1 = solo JRC, 2 = solo nuestro mapa, 3 = ambos
var acuerdo = nuestro.multiply(2).add(ref).selfMask().rename('acuerdo');
Map.addLayer(acuerdo, {min: 1, max: 3, palette: ['00ff00', 'ff0000', '0000ff']},
  '5b. Acuerdo con JRC (verde: solo JRC · rojo: solo nuestro · azul: ambos)');
var haAcuerdo = ee.List(HA.addBands(acuerdo).reduceRegion({
  reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'acuerdo'}),
  geometry: aoi, scale: 30, maxPixels: 1e10, tileScale: 4
}).get('groups'));
print('5. ha por combinación (1 solo JRC · 2 solo nuestro · 3 ambos), a 30 m:', haAcuerdo);
print('5. Fracción de la zona con dato en JRC ese mes:',
  jrcMes.gt(0).updateMask(zona).rename('v').reduceRegion({
    reducer: ee.Reducer.mean(), geometry: aoi, scale: 30, maxPixels: 1e10
  }).get('v'));

// Serie mensual JRC 2017–2021 en la zona (se superpone a la nuestra en Python)
var serieJRC = ee.ImageCollection('JRC/GSW1_4/MonthlyHistory')
  .filterDate('2017-01-01', '2022-01-01')
  .map(function (m) {
    var w = m.select('water');
    var s = HA.multiply(w.eq(2)).rename('agua')
      .addBands(HA.multiply(w.gt(0)).rename('observado'))
      .updateMask(zona)
      .reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: 30, maxPixels: 1e10, tileScale: 4});
    return ee.Feature(null, {
      'system:time_start': m.get('system:time_start'),
      mes: ee.Date(m.get('system:time_start')).format('YYYY-MM'),
      ha_agua_jrc: s.get('agua'),
      ha_observada_jrc: s.get('observado')
    });
  });
print(ui.Chart.feature.byFeature({
  features: serieJRC, xProperty: 'system:time_start', yProperties: ['ha_agua_jrc']
}).setChartType('LineChart').setOptions({
  title: '5. Superficie de agua según JRC mensual en la zona (ha), 2017–2021',
  vAxis: {title: 'ha'}, pointSize: 2, lineWidth: 1, legend: {position: 'none'}, colors: ['00a000']
}));

// ===== 6. EXPORTAR PUNTOS Y TABLAS ==========================================
Export.table.toDrive({
  collection: muestras, description: 'giribaile_puntos_validacion', folder: 'APAIT_GrupoK',
  fileFormat: 'GeoJSON'
});
Export.table.toAsset({
  collection: validacion, description: 'giribaile_puntos_validacion_asset',
  assetId: ASSET_DESTINO
});
Export.table.toDrive({
  collection: serieJRC, description: 'giribaile_jrc_mensual', folder: 'APAIT_GrupoK',
  fileFormat: 'CSV', selectors: ['mes', 'ha_agua_jrc', 'ha_observada_jrc']
});

// ===== 7. (OPCIONAL, +nota) RANDOM FOREST FRENTE AL UMBRAL ====================
var predictores = img
  .addBands(mndwi)
  .addBands(img.normalizedDifference(['B3', 'B8']).rename('NDWI'))
  .updateMask(zona);
var datos = predictores.sampleRegions({
  collection: validacion, properties: ['clase'], scale: ESCALA, geometries: true, tileScale: 4
}).randomColumn('azar', 7);
var entrenamiento = datos.filter(ee.Filter.lt('azar', 0.7));
var prueba        = datos.filter(ee.Filter.gte('azar', 0.7));
print('7. Puntos de entrenamiento / prueba:', entrenamiento.size(), prueba.size());

var rf = ee.Classifier.smileRandomForest(100).train({
  features: entrenamiento, classProperty: 'clase', inputProperties: predictores.bandNames()
});
var clasificado = predictores.classify(rf).clip(aoi);
Map.addLayer(clasificado.selfMask(), {palette: ['ff00ff']}, '7a. Agua según Random Forest', false);
Map.addLayer(pred.add(clasificado.multiply(2)).selfMask(),
  {min: 1, max: 3, palette: ['ffa500', 'ff00ff', '800000']},
  '7b. Umbral frente a RF (naranja: solo umbral · rosa: solo RF · granate: ambos)', false);

// Las dos clasificaciones evaluadas con los MISMOS puntos de prueba
var matrizRF = prueba.classify(rf).errorMatrix('clase', 'classification');
var matrizUmbral = pred.sampleRegions({
  collection: prueba, properties: ['clase'], scale: ESCALA, tileScale: 4
}).errorMatrix('clase', 'pred');
print('7. Matriz RF (puntos de prueba):', matrizRF, 'Exactitud RF:', matrizRF.accuracy());
print('7. Matriz umbral (mismos puntos de prueba):', matrizUmbral, 'Exactitud umbral:', matrizUmbral.accuracy());
print('7. Importancia de las variables:', ee.Dictionary(rf.explain()).get('importance'));
