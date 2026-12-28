export const GITHUB_URL = 'https://github.com/chqmoon/frameo';

export const transitionOptions = [
  { value: 'kenburns', label: 'Ken Burns', description: '缓慢推拉与平移，接近 Mac 屏保的自然动感' },
  { value: 'fade', label: '柔和淡化', description: '照片轻柔交叠，安静且最适合长时间展示' },
  { value: 'slide', label: '平滑滑动', description: '沿水平方向切换，节奏更清晰' },
  { value: 'depth', label: '景深交融', description: '柔焦逐渐清晰，前后照片自然沉入彼此' },
  { value: 'reveal', label: '视差揭幕', description: '以柔和遮罩展开新照片，伴随克制的反向位移' },
  { value: 'iris', label: '光圈渐显', description: '从画面中心舒展圆形视野，像镜头光圈缓缓打开' },
  { value: 'random', label: '随机混搭', description: '在全部六种效果之间自然轮换，每次都有新鲜感' },
] as const;

export const fitOptions = [
  { value: 'blur', label: '模糊填充', description: '完整保留照片，背景用同图虚化自然延伸，横竖图都协调' },
  { value: 'contain', label: '完整适应', description: '不裁切，以纯色背景填补多余空间' },
  { value: 'cover', label: '充满屏幕', description: '无留边，按比例放大并裁切超出部分' },
  { value: 'tile', label: '原始平铺', description: '不放大低分辨率图片，以重复图案铺陈' },
] as const;
