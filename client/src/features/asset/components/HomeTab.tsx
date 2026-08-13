import { ColorClasses, COLORS } from '../tokens';

// 主页底部三张精选合集卡（纯展示）
const MOCK_IMAGES = [
  {
    id: '1',
    img: 'https://media.fab.com/image_previews/gallery_images/0f5b62c1-efc3-4d56-93ad-1caa19ecefdf/07671e4b-e989-4c7b-b37a-34d4805f9590.jpg',
    date: '2024 年 1 月 10 日',
    title: '写实高端纺织布料',
    desc: '天鹅绒多色变化、重磅耐磨牛仔丹宁、纳米级防护服装编织细节。',
  },
  {
    id: '2',
    img: 'https://media.fab.com/image_previews/gallery_images/fca77889-d448-4beb-b899-676638513f8c/25406d01-d8fe-45ae-87c4-2c91c4bb0adf.jpg',
    date: '2024 年 1 月 10 日',
    title: '公路与建筑工地构造',
    desc: '反光交通隔锥、边缘剥损防护路障、开裂风化老沥青路面层。',
  },
  {
    id: 'c3',
    img: 'https://media.fab.com/image_previews/gallery_images/2e8a8cd1-b849-4e47-8243-b3c2bf3197b0/8ec123e1-e946-4c6a-9ede-bdf5216067da.jpg',
    date: '2024 年 1 月 10 日',
    title: '中世纪神殿古朴晚宴',
    desc: '手打银制高脚圣杯、橡木盘香烤野猪、红土描金双耳瓶。',
  },
];

export default function HomeTab() {

  const now = new Date();

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6" id="home-featured-view">
      <div
        className="relative h-96 rounded-xl overflow-hidden shadow-2xl flex flex-col justify-end p-8 group"
        id="hero-banner-main"
        style={{
          backgroundImage: `url("https://cms-assets.unrealengine.com/cmgkv973w00cd07nb6u4xe9p5/resize=width:1920/quality=value:90/auto_image/cmhb50jtb6u9w07n1gpx4p75m")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="space-y-2 z-10">
          <div className="text-xs text-[#0ea5e9] font-bold tracking-widest font-mono">{now.toLocaleDateString()}</div>
          <h1 className="text-4xl font-extrabold tracking-tight text-white font-display uppercase">废弃堆置场 第一辑</h1>
          <p className="text-gray-300 text-sm max-w-md tracking-wide">
            一个人的废品，是另一个人的宝藏！极致写实的橡胶碎屑、带有干枯黏土的残损轮胎，以及生锈剥落的波纹金属底板，已全面录入测绘网格。
          </p>
          <div className="pt-3">
            <button
              id="hero-go-to-collection"
              className={`bg-[#0ea5e9] hover:bg-[#${COLORS.accentLight}] text-black hover:text-black font-extrabold text-[11px] tracking-widest px-6 py-3 rounded-lg uppercase shadow-lg transition-transform hover:-translate-y-0.5 active:translate-y-0`}
            >
              浏览该主题合集
            </button>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-bold uppercase tracking-widest mb-4 text-[#ffffff]">热门测绘合集探索</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6" id="three-bottom-collections">
          {MOCK_IMAGES.map((card) => (
            <div
              key={card.id}
              id={card.id}
              className={`h-48 rounded-lg overflow-hidden border ${ColorClasses.borderSubtle} ${ColorClasses.borderHover} transition-all relative group flex flex-col justify-end p-5`}
              style={{
                backgroundImage: `url("${card.img}")`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              <div className="text-[9px] text-[#0ea5e9] tracking-widest font-mono font-bold">{card.date}</div>
              <h4 className="text-lg font-bold text-white tracking-wide mt-0.5 group-hover:text-[#0ea5e9] transition-colors font-sans">{card.title}</h4>
              <p className="text-[10px] text-gray-400 mt-1 line-clamp-1">{card.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
