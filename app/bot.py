import asyncio, json, logging
from aiogram import Bot, Dispatcher, F
from aiogram.enums import ParseMode
from aiogram.filters import CommandStart, Command
from aiogram.types import Message, ReplyKeyboardMarkup, KeyboardButton, WebAppInfo
from aiohttp import web

from app.config import settings
from app.server import create_web_app

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(name)s | %(message)s")
log = logging.getLogger("webapp-bot")

def webapp_keyboard() -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[
            [
                KeyboardButton(
                    text="📘 Открыть обучение",
                    web_app=WebAppInfo(url=f"{settings.PUBLIC_BASE_URL}/")
                )
            ]
        ],
        resize_keyboard=True,
        one_time_keyboard=False,
        input_field_placeholder="Нажмите «Открыть обучение»"
    )

async def cmd_start(message: Message):
    await message.answer(
        "Привет! Это учебное мини-приложение по C++.\n"
        "Нажмите «📘 Открыть обучение» чтобы выбрать темы, пройти тесты и посмотреть статистику.",
        reply_markup=webapp_keyboard()
    )

async def cmd_help(message: Message):
    await message.answer("Команды: /start — открыть обучение.")

async def on_webapp_data(message: Message):
    log.info("📦 web_app_data от %s: %s", message.from_user.id, message.web_app_data.data)
    await message.answer("Статистика пока недоступна. Результаты внутри WebApp.")

async def main():
    web_app = create_web_app()
    runner = web.AppRunner(web_app)
    await runner.setup()
    site = web.TCPSite(runner, settings.WEB_HOST, settings.WEB_PORT)
    await site.start()
    log.info(f"🌐 WebApp: http://{settings.WEB_HOST}:{settings.WEB_PORT}  (через ngrok -> {settings.PUBLIC_BASE_URL})")

    bot = Bot(token=settings.BOT_TOKEN)
    dp = Dispatcher()
    await bot.delete_webhook(drop_pending_updates=False)

    dp.message.register(cmd_start,  CommandStart())
    dp.message.register(cmd_help,   Command("help"))
    dp.message.register(on_webapp_data, F.web_app_data)

    log.info("🤖 Bot polling запущен. Ctrl+C — остановка.")
    try:
        await dp.start_polling(bot, allowed_updates=dp.resolve_used_update_types())
    finally:
        await bot.session.close()
        await runner.cleanup()

if __name__ == "__main__":
    asyncio.run(main())
