/**
 * Bitquery GraphQL API Client for Polymarket
 * Fetches large trades (>100K USD) from Polymarket on Polygon
 */

const axios = require('axios');

class BitqueryClient {
  constructor(apiKey = null) {
    this.endpoint = 'https://graphql.bitquery.io';
    this.apiKey = apiKey || process.env.BITQUERY_API_KEY || '';
  }

  async _post(query, variables = {}) {
    try {
      const response = await axios.post(
        this.endpoint,
        { query, variables },
        {
          headers: {
            'Content-Type': 'application/json',
            ...(this.apiKey ? { 'X-API-KEY': this.apiKey } : {})
          },
          timeout: 30000
        }
      );

      if (response.data.errors) {
        console.error('GraphQL errors:', response.data.errors);
        return null;
      }

      return response.data.data;
    } catch (error) {
      console.error('Bitquery API error:', error.message);
      return null;
    }
  }

  /**
   * Get recent large Polymarket trades (>100K USD)
   */
  async getLargeTrades(minAmountUsd = 100000, limit = 50) {
    const query = `
      query GetLargeTrades($minAmount: Float!, $limit: Int!) {
        EVM(network: matic) {
          PredictionTrades(
            limit: { count: $limit }
            orderBy: { descending: Block_Time }
            where: {
              TransactionStatus: { Success: true }
              Trade: {
                Prediction: { Marketplace: { ProtocolName: { is: "polymarket" } } }
                OutcomeTrade: {
                  IsOutcomeBuy: true
                  CollateralAmountInUSD: { gt: $minAmount }
                }
              }
            }
          ) {
            Block {
              Number
              Time
            }
            Transaction {
              Hash
            }
            Trade {
              Prediction {
                Question {
                  Title
                  MarketId
                }
                Outcome {
                  Index
                  Label
                }
              }
              OutcomeTrade {
                Buyer
                Seller
                Amount
                CollateralAmount
                CollateralAmountInUSD
                Price
                IsOutcomeBuy
                TotalCollateralAmount
              }
            }
          }
        }
      }
    `;

    const data = await this._post(query, { minAmount: minAmountUsd, limit });
    return data?.EVM?.PredictionTrades || [];
  }

  /**
   * Get recent whale trades (large bets) - alias for getLargeTrades
   */
  async getWhaleTrades(minAmountUsd = 100000, limit = 50) {
    return this.getLargeTrades(minAmountUsd, limit);
  }

  /**
   * Get trades for a specific market
   */
  async getMarketTrades(marketId, minAmountUsd = 0, limit = 100) {
    const query = `
      query GetMarketTrades($marketId: String!, $minAmount: Float!, $limit: Int!) {
        EVM(network: matic) {
          PredictionTrades(
            limit: { count: $limit }
            orderBy: { descending: Block_Time }
            where: {
              TransactionStatus: { Success: true }
              Trade: {
                Prediction: { Question: { MarketId: { is: $marketId } } }
                OutcomeTrade: { CollateralAmountInUSD: { gt: $minAmount } }
              }
            }
          ) {
            Block {
              Number
              Time
            }
            Transaction {
              Hash
            }
            Trade {
              Prediction {
                Question {
                  Title
                  MarketId
                }
                Outcome {
                  Index
                  Label
                }
              }
              OutcomeTrade {
                Buyer
                Amount
                CollateralAmount
                CollateralAmountInUSD
                Price
                IsOutcomeBuy
              }
            }
          }
        }
      }
    `;

    const data = await this._post(query, { marketId, minAmount: minAmountUsd, limit });
    return data?.EVM?.PredictionTrades || [];
  }

  /**
   * Get largest trades in last N hours
   */
  async getLargestTradesLastHours(hours = 24, minAmountUsd = 100000, limit = 50) {
    const query = `
      query GetLargestTrades($hoursAgo: DateTime!, $minAmount: Float!, $limit: Int!) {
        EVM(network: matic) {
          PredictionTrades(
            limit: { count: $limit }
            orderBy: { descending: Trade_OutcomeTrade_CollateralAmountInUSD }
            where: {
              TransactionStatus: { Success: true }
              Block: { Time: { since: $hoursAgo } }
              Trade: {
                Prediction: { Marketplace: { ProtocolName: { is: "polymarket" } } }
                OutcomeTrade: { CollateralAmountInUSD: { gt: $minAmount } }
              }
            }
          ) {
            Block {
              Number
              Time
            }
            Transaction {
              Hash
            }
            Trade {
              Prediction {
                Question {
                  Title
                  MarketId
                }
                Outcome {
                  Index
                  Label
                }
              }
              OutcomeTrade {
                Buyer
                Amount
                CollateralAmount
                CollateralAmountInUSD
                Price
                IsOutcomeBuy
              }
            }
          }
        }
      }
    `;

    const hoursAgo = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
    const data = await this._post(query, { hoursAgo, minAmount: minAmountUsd, limit });
    return data?.EVM?.PredictionTrades || [];
  }

  /**
   * Get top traders by volume
   */
  async getTopTraders(minAmountUsd = 10000, limit = 20) {
    const query = `
      query GetTopTraders($minAmount: Float!, $limit: Int!) {
        EVM(network: matic) {
          PredictionTrades(
            limit: { count: $limit }
            orderBy: { descendingByField: "sumVolume" }
            where: {
              TransactionStatus: { Success: true }
              Trade: {
                Prediction: { Marketplace: { ProtocolName: { is: "polymarket" } } }
              }
            }
          ) {
            sumVolume: sum(
              of: Trade_OutcomeTrade_CollateralAmountInUSD
              if: { Trade: { OutcomeTrade: { IsOutcomeBuy: true } } }
            )
            Trade {
              OutcomeTrade {
                Buyer
              }
            }
          }
        }
      }
    `;

    const data = await this._post(query, { minAmount: minAmountUsd, limit });
    return data?.EVM?.PredictionTrades || [];
  }
}

module.exports = { BitqueryClient };
