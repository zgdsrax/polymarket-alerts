/**
 * Polymarket WebSocket Client for real-time trade streaming
 * No API key required!
 */

const WebSocket = require('ws');

class PolymarketWSClient {
  constructor(onTrade = null) {
    this.wsUrl = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';
    this.onTrade = onTrade;
    this.ws = null;
    this.reconnectDelay = 5000;
    this.subscriptions = new Set();
  }

  connect() {
    console.log('🔌 Connecting to Polymarket WebSocket...');

    try {
      this.ws = new WebSocket(this.wsUrl);

      this.ws.on('open', () => {
        console.log('✅ Connected to Polymarket WebSocket');
      });

      this.ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data);

          // Handle different message types
          if (msg.type === 'subscribe' || msg.type === 'unsubscribe') {
            console.log(`📨 ${msg.type}: ${msg.channel}`);
            return;
          }

          // Trade updates
          if (msg.channel === 'trades' && msg.data) {
            for (const trade of msg.data) {
              this.handleTrade(trade);
            }
          }

          // Orderbook updates
          if (msg.channel === 'orderbook' && msg.data) {
            // Can handle orderbook updates here if needed
          }

        } catch (e) {
          // Ignore parse errors
        }
      });

      this.ws.on('close', () => {
        console.log('❌ WebSocket disconnected, reconnecting in 5s...');
        setTimeout(() => this.connect(), this.reconnectDelay);
      });

      this.ws.on('error', (err) => {
        console.error('WebSocket error:', err.message);
      });

    } catch (err) {
      console.error('Failed to connect:', err.message);
      setTimeout(() => this.connect(), this.reconnectDelay);
    }
  }

  handleTrade(trade) {
    if (this.onTrade) {
      this.onTrade(trade);
    }
  }

  subscribeToMarket(marketId) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.log('⚠️ Not connected, queuing subscription...');
      this.subscriptions.add(marketId);
      return;
    }

    const msg = {
      type: 'subscribe',
      channel: 'trades',
      marketUuid: marketId
    };

    this.ws.send(JSON.stringify(msg));
    console.log(`📡 Subscribed to market: ${marketId.substring(0, 20)}...`);
  }

  unsubscribeFromMarket(marketId) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const msg = {
      type: 'unsubscribe',
      channel: 'trades',
      marketUuid: marketId
    };

    this.ws.send(JSON.stringify(msg));
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

module.exports = { PolymarketWSClient };
