/**
 * 学习错题本 · 配置
 * 这里的 anon key 是 Supabase 的「公开密钥」，设计上就可以放在前端页面里，
 * 数据安全由数据库的行级安全策略（RLS）控制。
 */
window.APP_CONFIG = {
  supabaseUrl: "https://bucjkepvtrcfxfuiuort.supabase.co",
  supabaseAnonKey:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2prZXB2dHJjZnhmdWl1b3J0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2NzczOTEsImV4cCI6MjExMjI1MzM5MX0.Jraxz3VZeUeCTjAtirkOkpMic4pF3dzGHYP5_ny19zU",
  table: "mistakes",
};
