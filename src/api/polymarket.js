/**
 * Polymarket Public API Client
 * No API key required for market data
 */

const axios = require('axios');

class PolymarketClient {
  constructor() {
    this.gammaEndpoint = 'https://gamma-api.polymarket.com';
    this.clobEndpoint = 'https://clob.polymarket.com';
  }

  async _get(url) {
    try {
      const response = await axios.get(url, { timeout: 15000 });
      return response.data;
    } catch (error) {
      console.error(`API error (${url}):`, error.message);
      return null;
    }
  }

  /**
   * Get markets by volume
   */
  async getMarkets(limit = 50) {
    const url = `${this.gammaEndpoint}/markets?limit=${limit}&closed=false&archived=false`;
    return this._get(url);
  }

  /**
   * Get a specific market by ID
   */
  async getMarket(marketId) {
    const url = `${this.gammaEndpoint}/markets/${marketId}`;
    return this._get(url);
  }

  /**
   * Get orderbook for a market
   */
  async getOrderBook(marketId) {
    const url = `${this.clobEndpoint}/orderbook?marketUuid=${marketId}`;
    return this._get(url);
  }

  /**
   * Get recent trades for a market
   */
  async getTrades(marketId, limit = 100) {
    const url = `${this.clobEndpoint}/trades?marketUuid=${marketId}&limit=${limit}`;
    return this._get(url);
  }

  /**
   * Get all markets (for searching)
   */
  async getAllMarkets(limit = 1000) {
    const url = `${this.gammaEndpoint}/markets?limit=${limit}`;
    return this._get(url);
  }
}

module.exports = { PolymarketClient };
