/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 05
 * VALIDACIÓN: PUNTOS FOTOINTERPRETADOS, MATRIZ DE CONFUSIÓN, COMPARACIÓN CON
 * JRC GLOBAL SURFACE WATER MENSUAL Y RANDOM FOREST (opcional)
 *
 * Embalse de Giribaile (río Guadalimar, Jaén), periodo 2017–2025.
 * Base: sesion_3_3.js.
 *
 * PUNTOS DE VALIDACIÓN: 104 puntos fotointerpretados sobre la imagen del
 * 05/10/2022 (capa 1a), guardados como asset compartido en lectura
 * (ASSET_PUNTOS; copia en datos/giribaile_puntos_validacion.geojson).
 *
 * Genera las cifras de la diapositiva 6 (Validación):
 *   - matriz de confusión, exactitud global (94,2 %) y kappa (0,88)
 *   - acuerdo con JRC mensual y exportación de su serie (r = 0,986 en 06_analisis.js)
 *   - Random Forest frente al umbral (96,2 % los dos)
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-3.5300, 38.0600], [-3.3493, 38.0600], [-3.3493, 38.1450], [-3.5300, 38.1450], [-3.5300, 38.0600]
]]);
var INICIO = '2017-01-01';
var FIN    = '2026-01-01';
var ESCALA = 20;
var UMBRAL_MNDWI = 0.156;   // mediana de Otsu de 9 finales de verano (script 02, bloque 4)
var MIN_PIXELES = 25;            // 25 píxeles de 20 m = 1 ha
var FECHA_VALIDACION = '2022-10-05';  // FECHA_MIN_2224 de la consola de scripts/06_analisis.js
var FECHA_JRC        = '2020-10-15';  // FECHA_MIN_1820 (JRC mensual llega hasta 2021)
var ASSET_PUNTOS = 'users/pablo2005casvi/giribaile_puntos_validacion';   // compartido en lectura

Map.centerObject(aoi, 12);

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
  '1. Imagen de validación ' + FECHA_VALIDACION + ' (agua en negro)');

// ===== 2. PUNTOS DE VALIDACIÓN ==============================================
var validacion = ee.FeatureCollection(ASSET_PUNTOS);    // propiedad clase: 1 = agua, 0 = no agua
print('2. Nº de puntos por clase (1 = agua, 0 = no agua):', validacion.aggregate_histogram('clase'));

// ===== 3. VALOR PREDICHO EN CADA PUNTO ======================================
var muestras = pred.sampleRegions({
  collection: validacion, properties: ['clase'], scale: ESCALA, geometries: true, tileScale: 4
});
var iguales = ee.Filter.equals({leftField: 'clase', rightField: 'pred'});
Map.addLayer(muestras.filter(iguales.not()), {color: 'ff0000'}, '3. Errores (rojo)');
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

// 1 = solo JRC, 2 = solo nuestro mapa, 3 = ambos
var acuerdo = nuestro.multiply(2).add(ref).selfMask().rename('acuerdo');
Map.addLayer(acuerdo, {min: 1, max: 3, palette: ['00ff00', 'ff0000', '0000ff']},
  '5. Acuerdo con JRC (verde: solo JRC · rojo: solo nuestro · azul: ambos)');
var haAcuerdo = ee.List(HA.addBands(acuerdo).reduceRegion({
  reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'acuerdo'}),
  geometry: aoi, scale: 30, maxPixels: 1e10, tileScale: 4
}).get('groups'));
print('5. ha por combinación (1 solo JRC · 2 solo nuestro · 3 ambos), a 30 m:', haAcuerdo);

// Serie mensual JRC 2017–2021 en la zona (se compara con la nuestra en 06_analisis.js)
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
// ===== 6. EXPORTAR LA SERIE MENSUAL DE JRC (como asset, para 06_analisis.js) ==
Export.table.toAsset({
  // Un asset no admite filas sin geometría: se les pone el punto de la presa
  collection: ee.FeatureCollection(serieJRC).select(['mes', 'ha_agua_jrc', 'ha_observada_jrc'])
    .map(function (f) { return ee.Feature(f).setGeometry(ee.Geometry.Point([-3.5115, 38.0929])); }),
  description: 'giribaile_jrc_mensual',
  assetId: 'users/pablo2005casvi/giribaile_jrc_mensual'
});

// ===== 7. RANDOM FOREST FRENTE AL UMBRAL (mejora opcional del enunciado) ======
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
// Las dos clasificaciones evaluadas con los MISMOS puntos de prueba
var matrizRF = prueba.classify(rf).errorMatrix('clase', 'classification');
var matrizUmbral = pred.sampleRegions({
  collection: prueba, properties: ['clase'], scale: ESCALA, tileScale: 4
}).errorMatrix('clase', 'pred');
print('7. Matriz RF (puntos de prueba):', matrizRF, 'Exactitud RF:', matrizRF.accuracy());
print('7. Matriz umbral (mismos puntos de prueba):', matrizUmbral, 'Exactitud umbral:', matrizUmbral.accuracy());
print('7. Importancia de las variables:', ee.Dictionary(rf.explain()).get('importance'));
