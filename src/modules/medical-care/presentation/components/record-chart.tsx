import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { Action, Card, Copy } from '@/src/shared/presentation/components/flow-ui';
import { Colors } from '@/src/shared/presentation/theme';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import type { Series } from '@/src/modules/monitoring/application/use-cases/measurement-series';

/** Eje X temporal real (no une puntos con tiempos inventados). Cada unidad se dibuja por separado. */
export function RecordChart({ series, label }: { series: Series; label: string }) {
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [showValues, setShowValues] = useState(false);
  const points = series.points;
  if (!points.length) return <Card><Copy>{label}: sin mediciones en el período.</Copy></Card>;
  const min = points.reduce((v, p) => Math.min(v, p.value), points[0].value); const max = points.reduce((v, p) => Math.max(v, p.value), points[0].value);
  const start = Date.parse(points[0].measuredAt); const end = Date.parse(points[points.length - 1].measuredAt);
  const x = (time: string) => 45 + (end === start ? 135 : 270 * (Date.parse(time) - start) / (end - start));
  const y = (value: number) => 15 + (max === min ? 60 : 120 * (max - value) / (max - min));
  const format = (value: string) => new Date(value).toLocaleDateString('es-CL');
  return <Card>
    <Copy>{label}{series.unit ? ` (${series.unit})` : ' (unidad no informada)'}</Copy>
    <View accessibilityLabel={`Gráfico de ${label}, ${points.length} mediciones`}>
      <Svg viewBox="0 0 330 160" width="100%" height={160}>
        <Line x1={45} y1={10} x2={45} y2={140} stroke={theme.border} />
        <Line x1={45} y1={140} x2={315} y2={140} stroke={theme.border} />
        <SvgText x={40} y={max === min ? 79 : 19} fontSize={10} textAnchor="end" fill={theme.text}>{String(max)}</SvgText>
        {min !== max && <SvgText x={40} y={139} fontSize={10} textAnchor="end" fill={theme.text}>{String(min)}</SvgText>}
        {points.length > 1 && <Polyline points={points.map(p => `${x(p.measuredAt)},${y(p.value)}`).join(' ')} fill="none" stroke={theme.primary} strokeWidth={2} />}
        {points.map(p => <Circle key={p.readingId} cx={x(p.measuredAt)} cy={y(p.value)} r={points.length > 60 ? 1.5 : 3} fill={theme.primary} />)}
      </Svg>
    </View>
    <Copy>{format(points[0].measuredAt)} – {format(points[points.length - 1].measuredAt)} · {points.length} registros</Copy>
    <Action secondary label={showValues ? 'Ocultar valores' : 'Ver valores registrados'} onPress={() => setShowValues(v => !v)} />
    {showValues && points.slice().reverse().map(p => <Copy key={p.readingId}>{new Date(p.measuredAt).toLocaleString('es-CL')}: {p.value} {series.unit ?? ''}</Copy>)}
  </Card>;
}
