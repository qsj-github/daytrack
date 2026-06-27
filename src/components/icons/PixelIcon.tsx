import type { SVGProps } from 'react';

interface PixelIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * 像素风图标复合组件（带具体颜色的精致版）。
 *
 * 设计原则（composition-patterns）：
 * - 每个图标是独立显式变体，不通过 boolean prop 切换风格
 * - 通过 Object.assign 提供命名空间 + 静态属性两种访问方式
 * - SVG 用 <rect> 网格绘制，每个图标用 1-3 种颜色构成
 * - 颜色硬编码（非 currentColor），保证视觉一致性
 */

// 像素数据：每行 16 字符，'1'=主色 '2'=描边色 '3'=装饰色 ' '=透明
type PixelRow = string;
type PixelData = PixelRow[];

// 颜色映射：每个图标的 1/2/3 对应不同颜色
const COLOR_MAP = {
  bug: { '1': '#E8A04A', '2': '#2A2A3A' },         // 橙色三角 + 深色感叹号
  settings: { '1': '#5B5BD6', '2': '#FFFFFF' },     // 紫色齿轮 + 白色中心孔
  moon: { '1': '#E87AAE', '2': '#FFFFFF' },         // 粉色月牙 + 白色内描边
  sun: { '1': '#E8A04A', '2': '#FFFFFF' },          // 橙色太阳 + 白色外圈
} as const;

const BUG_PIXELS: PixelData = [
  '                ',
  '       11       ',
  '      1111      ',
  '     111111     ',
  '    11111111    ',
  '   1111111111   ',
  '  111111111111  ',
  '  111111111111  ',
  '  111111111111  ',
  '  111111111111  ',
  '  111111111111  ',
  '    11111111    ',
  '     111111     ',
  '      1111      ',
  '       11       ',
  '                ',
];

const BUG_INNER: PixelData = [
  '                ',
  '                ',
  '                ',
  '                ',
  '                ',
  '                ',
  '       22       ',
  '       22       ',
  '       22       ',
  '       22       ',
  '                ',
  '                ',
  '       22       ',
  '                ',
  '                ',
  '                ',
];

const SETTINGS_PIXELS: PixelData = [
  '                ',
  '       11       ',
  '      1111      ',
  '     11  11     ',
  '  11  1    1  11',
  ' 1  1        1  1',
  ' 1            1 ',
  ' 1   22  22   1 ',
  ' 1   22  22   1 ',
  ' 1            1 ',
  ' 1  1        1  1',
  '  11  1    1  11',
  '     11  11     ',
  '      1111      ',
  '       11       ',
  '                ',
];

const MOON_PIXELS: PixelData = [
  '                ',
  '   111111       ',
  '  11111111      ',
  ' 1111111111     ',
  ' 111111111111   ',
  ' 1111111111111  ',
  ' 1111111111111  ',
  ' 1111111111111  ',
  ' 1111111111111  ',
  ' 1111111111111  ',
  ' 111111111111   ',
  ' 1111111111     ',
  '  11111111      ',
  '   111111       ',
  '                ',
  '                ',
];

const MOON_INNER: PixelData = [
  '                ',
  '                ',
  '                ',
  '      22222     ',
  '     2222222    ',
  '     22222222   ',
  '     22222222   ',
  '     22222222   ',
  '     22222222   ',
  '     22222222   ',
  '     2222222    ',
  '      22222     ',
  '                ',
  '                ',
  '                ',
  '                ',
];

const SUN_PIXELS: PixelData = [
  '                ',
  '       11       ',
  '       11       ',
  '   11  11  11   ',
  '    11 11 11    ',
  '     111111     ',
  '  111111111111  ',
  ' 11111111111111 ',
  ' 11111111111111 ',
  '  111111111111  ',
  '     111111     ',
  '    11 11 11    ',
  '   11  11  11   ',
  '       11       ',
  '       11       ',
  '                ',
];

const SUN_INNER: PixelData = [
  '                ',
  '                ',
  '                ',
  '                ',
  '                ',
  '      2222      ',
  '      2222      ',
  '  222222222222  ',
  '  222222222222  ',
  '      2222      ',
  '      2222      ',
  '                ',
  '                ',
  '                ',
  '                ',
  '                ',
];

function renderPixels(
  pixels: PixelData,
  innerPixels: PixelData | null,
  colors: Record<string, string>,
  { size = 16, ...props }: PixelIconProps
) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="crispEdges"
      {...props}
    >
      {/* 主图层 */}
      {pixels.map((row, y) =>
        row.split('').map((cell, x) => {
          if (cell === ' ' || cell === '0' || !colors[cell]) return null;
          return (
            <rect
              key={`main-${x}-${y}`}
              x={x}
              y={y}
              width={1}
              height={1}
              fill={colors[cell]}
            />
          );
        })
      )}
      {/* 内部装饰图层（可选） */}
      {innerPixels?.map((row, y) =>
        row.split('').map((cell, x) => {
          if (cell === ' ' || cell === '0' || !colors[cell]) return null;
          return (
            <rect
              key={`inner-${x}-${y}`}
              x={x}
              y={y}
              width={1}
              height={1}
              fill={colors[cell]}
            />
          );
        })
      )}
    </svg>
  );
}

function BugIcon(props: PixelIconProps) {
  return renderPixels(BUG_PIXELS, BUG_INNER, COLOR_MAP.bug, props);
}

function SettingsIcon(props: PixelIconProps) {
  return renderPixels(SETTINGS_PIXELS, null, COLOR_MAP.settings, props);
}

function MoonIcon(props: PixelIconProps) {
  return renderPixels(MOON_PIXELS, MOON_INNER, COLOR_MAP.moon, props);
}

function SunIcon(props: PixelIconProps) {
  return renderPixels(SUN_PIXELS, SUN_INNER, COLOR_MAP.sun, props);
}

type IconName = 'bug' | 'settings' | 'moon' | 'sun';

const ICON_MAP: Record<IconName, (props: PixelIconProps) => JSX.Element> = {
  bug: BugIcon,
  settings: SettingsIcon,
  moon: MoonIcon,
  sun: SunIcon,
};

interface PixelIconByNameProps extends PixelIconProps {
  name: IconName;
}

function PixelIconByName({ name, ...props }: PixelIconByNameProps) {
  const Icon = ICON_MAP[name];
  return <Icon {...props} />;
}

export const PixelIcon = Object.assign(PixelIconByName, {
  Bug: BugIcon,
  Settings: SettingsIcon,
  Moon: MoonIcon,
  Sun: SunIcon,
});
