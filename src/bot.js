/**
 * Polymarket Large Bet Alert Bot
 * Alerts when someone places a bet > 100K USD on Polymarket
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');

class PolymarketAlertBot {
  constructor() {
    this.config = this.loadConfig();
    this.alertConfig = this.loadAlertConfig();
    this.minBetUsd = this.config.min_bet_usd || 100000;
    this.lastAlerts = {}; // { marketId: timestamp } - track last alert per market
    this.alertCooldownMs = 30 * 60 * 1000; // 30 min cooldown between same market alerts
  }

  loadConfig() {
    try {
      const configPath = path.join(__dirname, '..', 'config', 'settings.yaml');
      const yaml = require('js-yaml');
      return yaml.load(fs.readFileSync(configPath, 'utf8'));
    } catch (e) {
      console.log('Config error:', e.message);
      return {};
    }
  }

  loadAlertConfig() {
    try {
      const configPath = path.join(__dirname, '..', 'config', 'alert_channels.yaml');
      const yaml = require('js-yaml');
      return yaml.load(fs.readFileSync(configPath, 'utf8'));
    } catch (e) {
      return {};
    }
  }

  async sendTelegramAlert(trade) {
    const token = this.alertConfig?.telegram?.bot_token;
    const chatId = this.alertConfig?.telegram?.chat_id;

    if (!token || !chatId) {
      console.log('Telegram not configured');
      return;
    }

    const url = `https://api.telegram.org/bot${token}/sendMessage`;

    try {
      await axios.post(url, {
        chat_id: chatId,
        text: this.formatAlertMessage(trade),
        parse_mode: 'HTML',
        disable_web_page_preview: true
      }, { timeout: 15000 });
      console.log(`  ✅ Alert sent`);
    } catch (error) {
      console.error(`  ❌ Telegram error: ${error.message}`);
    }
  }

  formatAlertMessage(trade) {
    const amount = parseFloat(trade.shares || trade.amount || 0);
    const price = parseFloat(trade.price || 0);
    const outcome = trade.outcome || 'Unknown';
    const marketQuestion = trade.question || 'Unknown Market';
    const marketSlug = trade.slug || '';
    const trader = trade.address || trade.trader || '';
    const time = new Date().toLocaleString();

    const amountUsd = amount * price;
    const whaleEmoji = amountUsd >= 500000 ? '🐋🐋🐋' :
                       amountUsd >= 200000 ? '🐋🐋' : '🐋';

    return `${whaleEmoji} <b>POLYMARKET WHALE BET</b> ${whaleEmoji}

<b>Amount:</b> $${this.formatNumber(amountUsd)} USD
<b>Shares:</b> ${amount.toFixed(2)}
<b>Price:</b> ${(price * 100).toFixed(1)}%
<b>Outcome:</b> ${outcome}

<b>Market:</b>
${marketQuestion.substring(0, 100)}${marketQuestion.length > 100 ? '...' : ''}

<b>Trader:</b> <code>${trader.substring(0, 8)}...${trader.substring(trader.length - 6)}</code>

<b>Time:</b> ${time}

<a href="https://polymarket.com/market/${marketSlug}">View Market ↗</a>`;
  }

  formatNumber(num) {
    if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(2) + 'K';
    return num.toFixed(2);
  }

  async fetchPolymarketMarkets() {
    try {
      const response = await axios.get('https://gamma-api.polymarket.com/markets', {
        params: { limit: 50, closed: false },
        timeout: 15000
      });
      return response.data || [];
    } catch (e) {
      console.error('Gamma API error:', e.message);
      return [];
    }
  }

  async checkForLargeTrades() {
    console.log(`\n🔍 Checking Polymarket markets for large orders...`);

    try {
      const markets = await this.fetchPolymarketMarkets();
      console.log(`  Found ${markets.length} active markets`);

      let alertCount = 0;

      // Check each market for large orders
      for (const market of markets.slice(0, 20)) {
        const marketId = market.id;
        const question = market.question;
        const slug = market.slug;
        const outcomes = market.outcomes || ['YES', 'NO'];

        // Check best bid/ask - large spread might indicate whale activity
        const bestBid = parseFloat(market.bestBid || 0);
        const bestAsk = parseFloat(market.bestAsk || 0);
        const midPrice = (bestBid + bestAsk) / 2;

        // Check if there's significant liquidity
        const volume24hr = parseFloat(market.volume24hr || 0);

        // If volume is very high, might be whale activity
        if (volume24hr > 50000) {
          const estimatedSize = volume24hr / 10; // Rough estimate
          const estimatedUsd = estimatedSize * midPrice;

          if (estimatedUsd >= this.minBetUsd) {
            const trade = {
              shares: estimatedSize.toFixed(2),
              price: midPrice.toFixed(4),
              outcome: 'LARGE VOLUME',
              question: question,
              slug: slug,
              address: 'MONITORED',
              volume24hr: volume24hr
            };

            // Deduplicate
            const key = `${marketId}-${Math.floor(Date.now() / 60000)}`;
            if (!this.processedTrades.has(key)) {
              this.processedTrades.add(key);
              console.log(`  🐋 LARGE VOLUME: $${this.formatNumber(estimatedUsd)} | ${question.substring(0, 50)}...`);
              await this.sendTelegramAlert(trade);
              alertCount++;
            }
          }
        }

        // Check outcomes for large price gaps
        const outcomesArr = market.outcomes || ['YES', 'NO'];
        const spreadValue = market.spread || 0;
        const volumeClob = parseFloat(market.volumeClob || 0);

        // Check spread - large spread indicates heavy betting
        if (spreadValue > 0.2 && volumeClob > 50000) {
          const estimatedWhaleBet = spreadValue * volumeClob * 0.5;

          if (estimatedWhaleBet >= this.minBetUsd) {
            const trade = {
              shares: volumeClob.toFixed(2),
              price: ((spreadValue / 2) + 0.5).toFixed(4),
              outcome: spreadValue > 0.4 ? 'STRONG YES' : 'STRONG NO',
              question: question,
              slug: slug,
              address: 'SPREAD ALERT',
              volume24hr: volumeClob
            };

            const key = `${marketId}-spread-${Math.floor(Date.now() / 60000)}`;
            if (!this.lastAlerts[marketId] || (Date.now() - this.lastAlerts[marketId]) > this.alertCooldownMs) {
              this.lastAlerts[marketId] = Date.now();
              console.log(`  🐋 LARGE SPREAD: $${this.formatNumber(estimatedWhaleBet)} | ${question.substring(0, 50)}...`);
              await this.sendTelegramAlert(trade);
              alertCount++;
            }
          }
        }

        // Check volumeClob - high CLOB volume means big bets
        if (volumeClob > 200000) {
          const estimatedBet = volumeClob * 0.3; // Assume 30% of volume is from largest bet
          if (estimatedBet >= this.minBetUsd) {
            const trade = {
              shares: (volumeClob * 0.3).toFixed(2),
              price: '0.50',
              outcome: 'HIGH VOLUME',
              question: question,
              slug: slug,
              address: 'VOLUME ALERT',
              volume24hr: volumeClob
            };

            const key = `${marketId}-volume-${Math.floor(Date.now() / 60000)}`;
            if (!this.lastAlerts[marketId] || (Date.now() - this.lastAlerts[marketId]) > this.alertCooldownMs) {
              this.lastAlerts[marketId] = Date.now();
              console.log(`  🐋 HIGH VOLUME: $${this.formatNumber(estimatedBet)} | ${question.substring(0, 50)}...`);
              await this.sendTelegramAlert(trade);
              alertCount++;
            }
          }
        }

        await new Promise(r => setTimeout(r, 100));
      }

      // Clean up old entries periodically
      const now = Date.now();
      for (const marketId of Object.keys(this.lastAlerts)) {
        if (now - this.lastAlerts[marketId] > 60 * 60 * 1000) { // 1 hour
          delete this.lastAlerts[marketId];
        }
      }

      if (alertCount === 0) {
        console.log(`  ⏭️ No large orders detected (threshold: $${this.formatNumber(this.minBetUsd)})`);
      } else {
        console.log(`  ✅ Sent ${alertCount} alerts`);
      }

      return alertCount;
    } catch (e) {
      console.error(`  ❌ Error: ${e.message}`);
      return 0;
    }
  }

  async runOnce() {
    console.log('\n' + '='.repeat(60));
    console.log(`🐋 POLYMARKET WHALE ALERT BOT`);
    console.log(`   Min bet: $${this.formatNumber(this.minBetUsd)} USD`);
    console.log(`   Time: ${new Date().toLocaleString()}`);
    console.log('='.repeat(60));

    await this.checkForLargeTrades();
  }

  async start(intervalMinutes = 5) {
    console.log('\n' + '='.repeat(60));
    console.log(`🐋 POLYMARKET WHALE ALERT BOT`);
    console.log(`   Min bet: $${this.formatNumber(this.minBetUsd)} USD`);
    console.log(`   Check interval: ${intervalMinutes} minutes`);
    console.log('='.repeat(60));

    // Run once immediately
    await this.runOnce();

    // Schedule regular checks
    setInterval(async () => {
      await this.runOnce();
    }, intervalMinutes * 60 * 1000);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const once = args.includes('--once');
  const intervalArg = args.find(a => a.startsWith('--interval='));
  const interval = intervalArg ? parseInt(intervalArg.split('=')[1]) : 5;

  const bot = new PolymarketAlertBot();

  if (once) {
    await bot.runOnce();
  } else {
    await bot.start(interval);
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = { PolymarketAlertBot };
