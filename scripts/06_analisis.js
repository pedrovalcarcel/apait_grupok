/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo K · Script 06 (ALTERNATIVA: TODO EN GEE)
 * ANÁLISIS DE LA SERIE Y GRÁFICAS
 *
 * Sustituye a analisis/analisis_serie.py y analisis/figuras.py.
 * Lee tres tablas como assets:
 *   - la serie de 03_serie.js           (Export.table.toAsset en vez de toDrive)
 *   - la serie mensual de 05_validacion  (Export.table.toAsset en vez de toDrive)
 *   - los volúmenes del MITECO          (datos/volumen_oficial.csv subido como asset)
 ******************************************************************************/

// ===== 0. PARÁMETROS =======================================================
var ASSET_SERIE   = 'users/pablo2005casvi/giribaile_serie_agua';
var ASSET_JRC     = 'users/pablo2005casvi/giribaile_jrc_mensual';
var ASSET_VOLUMEN = 'users/pablo2005casvi/giribaile_volumen_oficial';

var MIN_VALIDO = 0.95;          // fracción mínima de la zona sin nubes
var VENTANA_DIAS = 45;          // mediana móvil centrada para los atípicos
var TOL_ATIPICO = 0.15;         // se descarta una fecha a más del 15 % de la mediana móvil
var SUPERFICIE_OFICIAL_HA = 2493;
var DIA_MS = 24 * 3600 * 1000;

// Convierte la columna de texto 'fecha' (o 'mes') en system:time_start
function conFecha(col, campo, formato, sufijo) {
  return col.map(function (f) {
    var t = ee.Date.parse(formato, ee.String(f.get(campo)).cat(sufijo));
    return f.set('system:time_start', t.millis());
  });
}

// ===== 1. LEER Y FILTRAR LA SERIE ============================================
var todas = conFecha(ee.FeatureCollection(ASSET_SERIE), 'fecha', 'YYYY-MM-dd', '')
  .filter(ee.Filter.notNull(['ha_agua', 'fraccion_valida']))
  .sort('system:time_start');
var validas = todas.filter(ee.Filter.gt('fraccion_valida', MIN_VALIDO));

// Atípicos: mediana de las fechas válidas a ±22,5 días de cada una (mín. 3 fechas)
var medio = VENTANA_DIAS / 2 * DIA_MS;
var conMediana = validas.map(function (f) {
  var t = ee.Number(f.get('system:time_start'));
  var vecinas = validas.filter(ee.Filter.rangeContains('system:time_start', t.subtract(medio), t.add(medio)));
  var mediana = vecinas.aggregate_array('ha_agua').reduce(ee.Reducer.median());
  var desvio = ee.Number(f.get('ha_agua')).subtract(mediana).abs().divide(mediana);
  var atipico = ee.Algorithms.If(vecinas.size().gte(3), desvio.gt(TOL_ATIPICO), 0);   // 1 = atípico, 0 = no
  return f.set('atipico', atipico);
});
var serie = conMediana.filter(ee.Filter.eq('atipico', 0));

print('Días con imagen:', todas.size(), '· con > 95 % válido:', validas.size(),
      '· atípicos:', conMediana.filter(ee.Filter.eq('atipico', 1)).size(),
      '· usados:', serie.size());

// ===== 2. FECHAS CLAVE ========================================================
function minimo(ini, fin) {
  return ee.Feature(serie.filterDate(ini, fin).sort('ha_agua').first());
}
var fMax  = ee.Feature(serie.sort('ha_agua', false).first());
var f1820 = minimo('2018-01-01', '2021-01-01');
var f2224 = minimo('2022-01-01', '2025-01-01');
var claves = ee.FeatureCollection([
  fMax.set('caso', 'FECHA_MAXIMO'), f1820.set('caso', 'FECHA_MIN_1820'), f2224.set('caso', 'FECHA_MIN_2224')
]).map(function (f) {
  return f.set('pct_oficial', ee.Number(f.get('ha_agua')).divide(SUPERFICIE_OFICIAL_HA).multiply(100));
});
print('Fechas clave (para los scripts 04 y 05):', claves.select(['caso', 'fecha', 'ha_agua', 'pct_oficial']));
var a = ee.Number(f1820.get('ha_agua')), b = ee.Number(f2224.get('ha_agua'));
print('Mínimo 2022–2024 respecto al de 2018–2020 (%):', b.divide(a).subtract(1).multiply(100));

// ===== 3. COMPARACIÓN CON EL VOLUMEN DEL MITECO ===============================
var volumen = conFecha(ee.FeatureCollection(ASSET_VOLUMEN), 'fecha', 'YYYY-MM-dd', '');
print('Mínimo oficial 2018–2020:', volumen.filterDate('2018-01-01', '2021-01-01').sort('hm3').first());
print('Mínimo oficial 2022–2024:', volumen.filterDate('2022-01-01', '2025-01-01').sort('hm3').first());

// Cada fecha de la serie con el volumen más cercano a ±4 días (como merge_asof)
var cercana = ee.Filter.maxDifference({
  difference: 4 * DIA_MS, leftField: 'system:time_start', rightField: 'system:time_start'
});
var unidas = ee.Join.saveBest({matchKey: 'vol', measureKey: 'dif'}).apply(serie, volumen, cercana)
  .map(function (f) { return f.set('hm3', ee.Feature(f.get('vol')).get('hm3')); });

var r = unidas.reduceColumns(ee.Reducer.pearsonsCorrelation(), ['ha_agua', 'hm3']).get('correlation');
var ajuste = unidas.reduceColumns(ee.Reducer.linearFit(), ['hm3', 'ha_agua']);
print('Fechas emparejadas (±4 días):', unidas.size());
print('Correlación superficie–volumen r:', r);
print('Ajuste lineal ha = a · hm3 + b:', ajuste);

// ===== 4. COMPARACIÓN CON JRC MENSUAL =========================================
var jrc = conFecha(ee.FeatureCollection(ASSET_JRC), 'mes', 'YYYY-MM-dd', '-01');
var obsMax = ee.Number(jrc.aggregate_max('ha_observada_jrc'));
var meses = jrc.filter(ee.Filter.gte('ha_observada_jrc', obsMax.multiply(0.95))).map(function (m) {
  var ini = ee.Date(m.get('system:time_start'));
  var delMes = serie.filterDate(ini, ini.advance(1, 'month'));
  return m.set('n', delMes.size(), 'ha_s2', delMes.aggregate_array('ha_agua').reduce(ee.Reducer.median()));
}).filter(ee.Filter.gt('n', 0)).map(function (m) {
  return m.set('dif', ee.Number(m.get('ha_s2')).subtract(m.get('ha_agua_jrc')));
});
print('Meses comparables con JRC:', meses.size());
print('Diferencia media S2 − JRC (ha):', meses.aggregate_mean('dif'));
print('Correlación con JRC r:', meses.reduceColumns(ee.Reducer.pearsonsCorrelation(), ['ha_s2', 'ha_agua_jrc']).get('correlation'));

// ===== 5. GRÁFICAS (las de la presentación) ==================================
// Letra grande para que se lea en la diapositiva: se descargan con el botón ↗
// (pestaña nueva) → Download PNG, con la ventana del navegador maximizada.
var LETRA = 44;
function ejes(titulo) {
  return {title: titulo, textStyle: {fontSize: LETRA}, titleTextStyle: {fontSize: LETRA, italic: false}};
}
var BASE = {
  fontSize: LETRA, titleTextStyle: {fontSize: LETRA, bold: true},
  legend: {position: 'top', textStyle: {fontSize: LETRA}},
  chartArea: {left: 190, top: 150, right: 40, bottom: 120}
};
function opciones(extra) {
  var o = JSON.parse(JSON.stringify(BASE));
  Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
  return o;
}

// Diapositiva 2: días con imagen y días válidos por año
var porAnio = ee.FeatureCollection(ee.List.sequence(2017, 2025).map(function (y) {
  var f = ee.Filter.calendarRange(y, y, 'year');
  return ee.Feature(null, {anio: ee.Number(y).format('%d'),
    dias: todas.filter(f).size(), validos: validas.filter(f).size()});
}));
print(ui.Chart.feature.byFeature({features: porAnio, xProperty: 'anio', yProperties: ['dias', 'validos']})
  .setChartType('ColumnChart').setOptions(opciones({
    title: 'Sentinel-2 L1C 2017–2025: días con imagen y sin nubes',
    vAxis: (function () { var v = ejes('días'); v.viewWindow = {min: 0}; return v; })(), hAxis: ejes(''),
    series: {0: {labelInLegend: 'días con imagen', color: 'c9d6e2'},
             1: {labelInLegend: '> 95 % sin nubes (Cloud Score+)', color: '1f6fb2'}}
  })));

// Diapositiva 3: la dibuja 02_umbral.js (bloque 4)

// Diapositiva 4: serie de superficie
print(ui.Chart.feature.byFeature({features: serie, xProperty: 'system:time_start', yProperties: ['ha_agua']})
  .setChartType('LineChart').setOptions(opciones({
    title: 'Superficie de agua · Sentinel-2 L1C, 2017–2025',
    vAxis: (function () { var v = ejes('ha de agua'); v.viewWindow = {min: 0}; return v; })(),
    hAxis: ejes(''), lineWidth: 4,
    legend: {position: 'none'}, colors: ['1f6fb2']
  })));

// Diapositiva 6: superficie frente a volumen
print(ui.Chart.feature.byFeature({features: unidas, xProperty: 'hm3', yProperties: ['ha_agua']})
  .setChartType('ScatterChart').setOptions(opciones({
    title: 'Sentinel-2 L1C frente a volumen MITECO, 2017–2025',
    hAxis: ejes('volumen MITECO (hm³)'), vAxis: ejes('superficie (ha)'), pointSize: 8,
    legend: {position: 'none'}, colors: ['1f6fb2'],
    trendlines: {0: {color: 'c2410c', lineWidth: 4}}
  })));
