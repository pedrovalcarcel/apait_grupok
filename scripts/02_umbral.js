/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 02
 * MÉTODO: HISTOGRAMA Y UMBRAL DE OTSU
 *
 * Embalse de Giribaile (río Guadalimar, Jaén), periodo 2017–2025.
 * Base: sesion_2b.js (mosaicos diarios y zona JRC) y sesion_2c.js (histograma
 *       y Otsu).
 *
 * Genera las cifras de la diapositiva 3 (Método):
 *   - histograma de MNDWI y umbral de Otsu frente al de la bibliografía (0)
 *     en una fecha de ejemplo
 *   - umbral de Otsu en una fecha despejada de finales de verano de cada año
 *     y su MEDIANA (0,156), que es el umbral fijo de los scripts 03, 04 y 05
 *   - exporta datos/giribaile_umbrales_otsu.csv (figuras/03_metodo_otsu.png)
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-3.5300, 38.0600], [-3.3493, 38.0600], [-3.3493, 38.1450], [-3.5300, 38.1450], [-3.5300, 38.0600]
]]);
var INICIO = '2017-01-01';
var FIN    = '2026-01-01';
var ANIOS  = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
var ESCALA = 20;                 // m (B11 es de 20 m)
var UMBRAL_BIBLIO = 0;           // MNDWI > 0 = agua (Xu, 2006)
// Ventana de calibración: finales de verano, cuando el vaso tiene orilla
// descubierta y el histograma es bimodal (agua / suelo)
var VERANO = [[8, 1], [10, 1]];  // del 1 de agosto al 1 de octubre

Map.centerObject(aoi, 12);

// ===== 1. ZONA JRC Y MOSAICOS DIARIOS (igual que sesion_2b.js) ================
var zona = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('max_extent')
  .clip(aoi).selfMask().rename('zona');

var S2TOA = ee.ImageCollection('COPERNICUS/S2_HARMONIZED');      // L1C (ver script 01)
var CS    = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];

var s2col = S2TOA.filterBounds(aoi).filterDate(INICIO, FIN)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70));
var cscol = CS.filterBounds(aoi).filterDate(INICIO, FIN);

function imagenDia(fecha) { // recibe una fecha y devuelve la imagen de un día lista para usar
  var f = ee.Date.parse('YYYY-MM-dd', fecha);
  var s2 = s2col.filterDate(f, f.advance(1, 'day')).mosaic();
  var cs = cscol.filterDate(f, f.advance(1, 'day')).mosaic();
  return s2.select(BANDAS).divide(10000)
    .updateMask(cs.select('cs_cdf').gte(0.60))
    .clip(aoi)
    .set('system:time_start', f.millis())
    .set('fecha', fecha);
}
function fechas(coleccion) { // recibe una colección de imgs y devuelve una lista de días donde hay alguna img
  return coleccion.aggregate_array('system:time_start')
    .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
    .distinct();
}
var dias = fechas(s2col).filter(ee.Filter.inList('item', fechas(cscol))); // lista de días procesables

function mndwi(img) { return img.normalizedDifference(['B3', 'B11']).rename('MNDWI'); } 

// ===== 2. FUNCIÓN DE OTSU (sesion_2c.js) =====================================
// Busca el valor que maximiza la varianza entre las dos clases del histograma.
function otsu(histograma) {
  histograma = ee.Dictionary(histograma);
  var cuentas = ee.Array(histograma.get('histogram'));
  var medias  = ee.Array(histograma.get('bucketMeans'));
  var n       = medias.length().get([0]);
  var total   = cuentas.reduce(ee.Reducer.sum(), [0]).get([0]);
  var suma    = medias.multiply(cuentas).reduce(ee.Reducer.sum(), [0]).get([0]);
  var media   = suma.divide(total);
  var varEntre = ee.List.sequence(1, n.subtract(1)).map(function (i) {
    var cA = cuentas.slice(0, 0, i);
    var nA = cA.reduce(ee.Reducer.sum(), [0]).get([0]);
    var mA = medias.slice(0, 0, i).multiply(cA)
      .reduce(ee.Reducer.sum(), [0]).get([0]).divide(nA);
    var nB = total.subtract(nA);
    var mB = suma.subtract(nA.multiply(mA)).divide(nB);
    return nA.multiply(mA.subtract(media).pow(2))
      .add(nB.multiply(mB.subtract(media).pow(2)));
  });
  return medias.slice(0, 0, n.subtract(1)).sort(varEntre).get([-1]);
}

// Histograma de MNDWI SOLO dentro de la zona del embalse
function histogramaZona(img) {
  return mndwi(img).updateMask(zona).reduceRegion({
    reducer: ee.Reducer.histogram(255, 0.01),
    geometry: aoi, scale: ESCALA, maxPixels: 1e10, bestEffort: true, tileScale: 4
  }).get('MNDWI');
}

var HA = ee.Image.pixelArea().divide(1e4);
function ha(mascara) {
  return ee.Number(mascara.rename('m').selfMask().multiply(HA).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
  }).get('m')).round();
}

// Fecha más despejada (según metadatos) de una ventana, entre los días con Cloud Score+
function fechaDespejada(ini, fin) {
  return s2col.filterDate(ini, fin).sort('CLOUDY_PIXEL_PERCENTAGE')
    .aggregate_array('system:time_start')
    .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
    .filter(ee.Filter.inList('item', dias))
    .get(0);
}

// ===== 3. FECHA DE EJEMPLO: HISTOGRAMA Y DOS UMBRALES =========================
var FECHA_EJEMPLO = fechaDespejada('2023-08-01', '2023-10-01');   // sequía 2022–2024
print('3. Fecha de ejemplo:', FECHA_EJEMPLO);
var ejemplo = imagenDia(FECHA_EJEMPLO);
Map.addLayer(ejemplo, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4}, '3a. Imagen de ejemplo (agua en negro)');

var mEj = mndwi(ejemplo);
Map.addLayer(mEj.updateMask(zona), {min: -0.6, max: 0.6, palette: ['ffffff', '00ffff', '0000ff']},
  '3b. MNDWI en la zona');

print(ui.Chart.image.histogram({
  image: mEj.updateMask(zona), region: aoi, scale: ESCALA, maxBuckets: 200, maxPixels: 1e9
}).setOptions({
  title: '3. Histograma de MNDWI en la zona del embalse (izquierda = suelo, derecha = agua)',
  hAxis: {title: 'MNDWI'}, vAxis: {title: 'nº de píxeles'}, legend: {position: 'none'}
}));
var umbralEj = ee.Number(otsu(histogramaZona(ejemplo)));
print('3. Umbral de Otsu en la fecha de ejemplo:', umbralEj);
print('3. Umbral de la bibliografía:', UMBRAL_BIBLIO);

var aguaBiblio = mEj.gt(UMBRAL_BIBLIO).updateMask(zona).rename('agua');
var aguaOtsu   = mEj.gt(umbralEj).updateMask(zona).rename('agua');
// 1 = solo bibliografía, 2 = solo Otsu, 3 = ambos
Map.addLayer(aguaBiblio.add(aguaOtsu.multiply(2)).selfMask(),
  {min: 1, max: 3, palette: ['ffd700', 'ff00ff', '0000ff']},
  '3c. Comparación (amarillo: solo 0 · rosa: solo Otsu · azul: ambos)');
print('3. ha de agua con umbral 0:', ha(aguaBiblio));
print('3. ha de agua con Otsu:', ha(aguaOtsu));

// ===== 4. OTSU EN UNA FECHA DE FINALES DE VERANO DE CADA AÑO ==================
// Si el umbral apenas cambia entre años, un umbral fijo (la mediana) sirve para
// toda la serie. Con el embalse lleno el histograma deja de ser bimodal y Otsu
// no es fiable: por eso no se calcula fecha a fecha.
var tablaOtsu = ee.FeatureCollection(ee.List(ANIOS).map(function (a) {
  var ini = ee.Date.fromYMD(a, VERANO[0][0], VERANO[0][1]);
  var fin = ee.Date.fromYMD(a, VERANO[1][0], VERANO[1][1]);
  var fecha = fechaDespejada(ini, fin);
  var img = imagenDia(fecha);
  var u = ee.Number(otsu(histogramaZona(img)));
  var m = mndwi(img).updateMask(zona);
  // Las dos superficies en una sola reducción
  var sumas = m.gt(UMBRAL_BIBLIO).rename('u0').addBands(m.gt(u).rename('uOtsu'))
    .multiply(HA).reduceRegion({
      reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
    });
  return ee.Feature(null, {
    anio: a,
    fecha: fecha,
    umbral_otsu: u,
    ha_umbral_0: ee.Number(sumas.get('u0')).round(),
    ha_umbral_otsu: ee.Number(sumas.get('uOtsu')).round()
  });
}));
// Se pide la tabla UNA sola vez al servidor con evaluate(); la mediana y el
// gráfico se hacen en el navegador. (Con varios print() de la misma tabla, GEE
// la recalcularía entera en cada uno.)
print('4. Calculando el umbral de Otsu de cada año (1–3 min)...');
tablaOtsu.evaluate(function (fc, error) {
  if (error) {
    print('4. Error o tiempo agotado: lanza la exportación giribaile_umbrales_otsu (Tasks)', error);
    return;
  }
  var filas = fc.features.map(function (f) { return f.properties; });
  var umbrales = filas.map(function (p) { return p.umbral_otsu; }).sort(function (a, b) { return a - b; });
  var m = umbrales.length;
  var mediana = m % 2 ? umbrales[(m - 1) / 2] : (umbrales[m / 2 - 1] + umbrales[m / 2]) / 2;
  filas.forEach(function (p) {
    print('4. ' + p.anio + ' · ' + p.fecha + ' · Otsu = ' + p.umbral_otsu.toFixed(3) +
      ' · ' + p.ha_umbral_0 + ' ha (umbral 0) · ' + p.ha_umbral_otsu + ' ha (Otsu)');
  });
  print('4. UMBRAL PARA LA SERIE (mediana de Otsu): ' +
    mediana.toFixed(3));
  // Gráfica de la diapositiva 3: letra grande y la mediana como línea.
  // Se descarga con ↗ (pestaña nueva) → Download PNG, con la ventana maximizada.
  var LETRA = 44;
  var datosGrafico = [['Año', 'Umbral de Otsu', 'Mediana ' + mediana.toFixed(3).replace('.', ',')]].concat(
    filas.map(function (p) { return [String(p.anio), p.umbral_otsu, mediana]; }));
  print(ui.Chart(datosGrafico).setChartType('ComboChart').setOptions({
    title: 'Otsu del MNDWI · Sentinel-2 L1C, agosto de cada año',
    fontSize: LETRA, titleTextStyle: {fontSize: LETRA, bold: true},
    seriesType: 'bars',
    series: {0: {color: '1f6fb2'}, 1: {type: 'line', color: 'c2410c', lineWidth: 5, lineDashStyle: [12, 8]}},
    vAxis: {title: 'umbral MNDWI', textStyle: {fontSize: LETRA}, titleTextStyle: {fontSize: LETRA, italic: false}},
    hAxis: {textStyle: {fontSize: LETRA}},
    legend: {position: 'top', textStyle: {fontSize: LETRA}},
    chartArea: {left: 190, top: 150, right: 40, bottom: 120}
  }));
});

// ===== 5. EXPORTAR LA TABLA DE UMBRALES ======================================
Export.table.toDrive({
  collection: tablaOtsu, description: 'giribaile_umbrales_otsu', folder: 'APAIT_GrupoK',
  fileFormat: 'CSV', selectors: ['anio', 'fecha', 'umbral_otsu', 'ha_umbral_0', 'ha_umbral_otsu']
});
