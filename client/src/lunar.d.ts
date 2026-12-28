declare module 'lunar-javascript' {
  interface LunarDate {
    getYearInGanZhi(): string;
    getMonthInChinese(): string;
    getDayInChinese(): string;
    getYearShengXiao(): string;
  }

  interface SolarDate {
    getLunar(): LunarDate;
  }

  export const Solar: {
    fromDate(date: Date): SolarDate;
  };
}
