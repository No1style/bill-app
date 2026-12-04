// Swiss editorial category palette: zero emoji, zero AI-purple/terracotta tells
export const EXPENSE_CATEGORIES = [
  { name: '餐饮', icon: 'food', color: '#e62e12' },
  { name: '交通', icon: 'transport', color: '#2436ff' },
  { name: '购物', icon: 'shopping', color: '#be123c' },
  { name: '日用', icon: 'daily', color: '#0d7c75' },
  { name: '娱乐', icon: 'entertainment', color: '#0e7490' },
  { name: '住房', icon: 'housing', color: '#050a5c' },
  { name: '通讯', icon: 'telecom', color: '#1d4ed8' },
  { name: '医疗', icon: 'medical', color: '#0a6847' },
  { name: '教育', icon: 'education', color: '#1e3a5f' },
  { name: '人情', icon: 'gift', color: '#d97706' },
  { name: '旅行', icon: 'travel', color: '#0284c7' },
  { name: '其他', icon: 'other', color: '#404040' }
];

export const INCOME_CATEGORIES = [
  { name: '工资', icon: 'salary', color: '#0a6847' },
  { name: '红包', icon: 'redpacket', color: '#e62e12' },
  { name: '转账', icon: 'transfer', color: '#2436ff' },
  { name: '理财', icon: 'invest', color: '#050a5c' },
  { name: '其他收入', icon: 'otherIncome', color: '#404040' }
];

const EXPENSE_KEYWORDS = [
  { category: '餐饮', keywords: ['美团', '饿了么', '餐', '饭', '咖啡', '瑞幸', '星巴克', '奶茶', '麦当劳', '肯德基', '茶百道', '霸王茶姬', '喜茶', '面', '火锅', '烧烤', '食堂', '外卖'] },
  { category: '交通', keywords: ['滴滴', '地铁', '公交', '高德', '12306', '加油', '停车', '打车', '单车', '青桔', '哈啰', '高速', '过路费', '火车', '机票'] },
  { category: '购物', keywords: ['淘宝', '京东', '拼多多', '天猫', '唯品会', '服饰', '鞋', '百货', '商城', '超市'] },
  { category: '日用', keywords: ['便利店', '全家', '罗森', '7-11', '屈臣氏', '日用', '纸巾', '洗护'] },
  { category: '通讯', keywords: ['话费', '移动', '联通', '电信', '流量', '宽带'] },
  { category: '娱乐', keywords: ['电影', '游戏', '视频会员', '腾讯视频', '爱奇艺', '网易云', 'qq音乐', 'b站', 'ktv', '网吧', 'steam'] },
  { category: '住房', keywords: ['房租', '物业', '水费', '电费', '燃气', '水电', '供暖'] },
  { category: '医疗', keywords: ['药', '医院', '诊所', '体检', '挂号', '牙科'] },
  { category: '教育', keywords: ['书', '课程', '学费', '培训', '文具', '考试'] },
  { category: '旅行', keywords: ['酒店', '民宿', '携程', '去哪儿', '飞猪', '景点', '门票'] },
  { category: '人情', keywords: ['红包', '礼金', '礼物', '鲜花'] }
];

const INCOME_KEYWORDS = [
  { category: '红包', keywords: ['红包'] },
  { category: '工资', keywords: ['工资', '薪资', '奖金', '报销', '补贴'] },
  { category: '理财', keywords: ['理财', '基金', '利息', '分红', '收益', '余额宝'] },
  { category: '转账', keywords: ['转账', '收款'] }
];

const CATEGORY_MAP = new Map(
  [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].map((item) => [item.name, item])
);

export function getCategories(type = 'expense') {
  return type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}

export function getCategoryMeta(name, type = 'expense') {
  const found = CATEGORY_MAP.get(name);
  if (found) return found;
  return type === 'income'
    ? INCOME_CATEGORIES[INCOME_CATEGORIES.length - 1]
    : EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

export function guessCategory(text = '', type = 'expense') {
  const normalized = String(text || '').toLowerCase();
  const rules = type === 'income' ? INCOME_KEYWORDS : EXPENSE_KEYWORDS;
  for (const rule of rules) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      return rule.category;
    }
  }
  return type === 'income' ? '其他收入' : '其他';
}
