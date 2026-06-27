import type { SVGProps } from 'react';

interface PixelIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * 像素风图标复合组件。
 *
 * 设计原则（composition-patterns）：
 * - 每个图标是独立显式变体，不通过 boolean prop 切换风格
 * - 通过 Object.assign 提供命名空间 + 静态属性两种访问方式
 * - SVG 用 <rect> 网格绘制，fill="currentColor" 适配主题
 */

// 16x16 像素网格：1 表示填充，0 表示透明
// 每个图标的像素数据用 16 行 16 列的字符串表示

const BUG_PIXELS = [
  '0000000000000000',
  '0010000000000100',
  '0111000000011100',
  '0011000000001100',
  '0000111111110000',
  '0001111111111000',
  '0011111111111100',
  '0111111111111110',
  '1111111111111111',
  '1111111111111111',
  '0111111111111110',
  '0011111111111100',
  '0001111111111000',
  '0000111111110000',
  '0000011001100000',
  '0000000000000000',
];

const SETTINGS_PIXELS = [
  '0000000000000000',
  '0000011111100000',
  '0001100000110000',
  '0011001111001100',
  '0110011001001100',
  '0110010010001100',
  '1100100000001100',
  '1100000000001100',
  '1100000000001100',
  '1100100000001100',
  '0110010010001100',
  '0110011001001100',
  '0011001111001100',
  '0001100000110000',
  '0000011111100000',
  '0000000000000000',
];

const MOON_PIXELS = [
  '0000000000000000',
  '0011111000000000',
  '0111111100000000',
  '1111111110000000',
  '1111111111000000',
  '1111111111100000',
  '1111111111100000',
  '1111111111000000',
  '1111111110000000',
  '0111111100000000',
  '0011111000000000',
  '0000000000000000',
  '0000000000000000',
  '0000000000000000',
  '0000000000000000',
  '0000000000000000',
];

const SUN_PIXELS = [
  '0000000000000000',
  '0000001000000000',
  '0010001000010000',
  '0000011100000000',
  '0000111110000000',
  '0011111111100000',
  '0011111111100000',
  '1111111111111000',
  '0011111111100000',
  '0011111111100000',
  '0000111110000000',
  '0000011100000000',
  '0010001000010000',
  '0000001000000000',
  '0000000000000000',
  '0000000000000000',
];

function renderPixels(
  pixels: string[],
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
      {pixels.map((row, y) =>
        row.split('').map((cell, x) =>
          cell === '1' ? (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width={1}
              height={1}
              fill="currentColor"
            />
          ) : null
        )
      )}
    </svg>
  );
}

function BugIcon(props: PixelIconProps) {
  return renderPixels(BUG_PIXELS, props);
}

function SettingsIcon(props: PixelIconProps) {
  return renderPixels(SETTINGS_PIXELS, props);
}

function MoonIcon(props: PixelIconProps) {
  return renderPixels(MOON_PIXELS, props);
}

function SunIcon(props: PixelIconProps) {
  return renderPixels(SUN_PIXELS, props);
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
