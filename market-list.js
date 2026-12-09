'use strict';
/* Lista incluida de empresas, ETFs y criptomonedas populares.
 * Formato: [ticker, nombre]. Para criptos: [símbolo, nombre, id de CoinGecko].
 * Los tickers con sufijo son de bolsas no estadounidenses:
 * .MC Madrid · .DE Alemania · .PA París · .AS Ámsterdam · .MI Milán · .SW Suiza · .L Londres
 */
const MARKET_LIST = {
  stock: [
    // EE. UU.
    ['AAPL', 'Apple'], ['MSFT', 'Microsoft'], ['NVDA', 'NVIDIA'], ['AMZN', 'Amazon'],
    ['GOOGL', 'Alphabet (Google)'], ['META', 'Meta Platforms'], ['TSLA', 'Tesla'],
    ['BRK-B', 'Berkshire Hathaway'], ['AVGO', 'Broadcom'], ['JPM', 'JPMorgan Chase'],
    ['V', 'Visa'], ['MA', 'Mastercard'], ['LLY', 'Eli Lilly'], ['UNH', 'UnitedHealth'],
    ['XOM', 'Exxon Mobil'], ['JNJ', 'Johnson & Johnson'], ['WMT', 'Walmart'],
    ['PG', 'Procter & Gamble'], ['HD', 'Home Depot'], ['COST', 'Costco'], ['KO', 'Coca-Cola'],
    ['PEP', 'PepsiCo'], ['MCD', "McDonald's"], ['NFLX', 'Netflix'], ['DIS', 'Disney'],
    ['AMD', 'AMD'], ['INTC', 'Intel'], ['ORCL', 'Oracle'], ['CRM', 'Salesforce'],
    ['ADBE', 'Adobe'], ['CSCO', 'Cisco'], ['IBM', 'IBM'], ['QCOM', 'Qualcomm'],
    ['PYPL', 'PayPal'], ['UBER', 'Uber'], ['ABNB', 'Airbnb'], ['NKE', 'Nike'],
    ['SBUX', 'Starbucks'], ['BA', 'Boeing'], ['PFE', 'Pfizer'], ['MRK', 'Merck'],
    ['ABBV', 'AbbVie'], ['BAC', 'Bank of America'], ['GS', 'Goldman Sachs'],
    ['CVX', 'Chevron'], ['T', 'AT&T'], ['VZ', 'Verizon'], ['PLTR', 'Palantir'],
    ['SHOP', 'Shopify'], ['SPOT', 'Spotify'], ['COIN', 'Coinbase'], ['MSTR', 'Strategy (MicroStrategy)'],
    ['BABA', 'Alibaba'], ['TSM', 'TSMC'], ['ASML', 'ASML'], ['NVO', 'Novo Nordisk'],
    ['RACE', 'Ferrari'], ['SONY', 'Sony'], ['TM', 'Toyota'], ['SHEL', 'Shell'],
    // España (IBEX 35)
    ['SAN.MC', 'Banco Santander'], ['BBVA.MC', 'BBVA'], ['ITX.MC', 'Inditex'],
    ['IBE.MC', 'Iberdrola'], ['CABK.MC', 'CaixaBank'], ['TEF.MC', 'Telefónica'],
    ['REP.MC', 'Repsol'], ['AMS.MC', 'Amadeus'], ['AENA.MC', 'Aena'], ['FER.MC', 'Ferrovial'],
    ['CLNX.MC', 'Cellnex'], ['SAB.MC', 'Banco Sabadell'], ['BKT.MC', 'Bankinter'],
    ['IAG.MC', 'IAG (Iberia)'], ['ELE.MC', 'Endesa'], ['NTGY.MC', 'Naturgy'],
    ['ACS.MC', 'ACS'], ['MAP.MC', 'Mapfre'], ['GRF.MC', 'Grifols'], ['RED.MC', 'Redeia'],
    ['ENG.MC', 'Enagás'], ['ANA.MC', 'Acciona'], ['ANE.MC', 'Acciona Energía'],
    ['IDR.MC', 'Indra'], ['MRL.MC', 'Merlin Properties'], ['COL.MC', 'Inmobiliaria Colonial'],
    ['ACX.MC', 'Acerinox'], ['MTS.MC', 'ArcelorMittal'], ['LOG.MC', 'Logista'],
    ['FDR.MC', 'Fluidra'], ['ROVI.MC', 'Laboratorios Rovi'], ['SCYR.MC', 'Sacyr'],
    ['SLR.MC', 'Solaria'], ['UNI.MC', 'Unicaja'], ['PUIG.MC', 'Puig'],
    // Europa
    ['SAP.DE', 'SAP'], ['SIE.DE', 'Siemens'], ['ALV.DE', 'Allianz'], ['ADS.DE', 'Adidas'],
    ['BMW.DE', 'BMW'], ['MBG.DE', 'Mercedes-Benz'], ['VOW3.DE', 'Volkswagen'],
    ['MC.PA', 'LVMH'], ['OR.PA', "L'Oréal"], ['RMS.PA', 'Hermès'], ['AIR.PA', 'Airbus'],
    ['TTE.PA', 'TotalEnergies'], ['NESN.SW', 'Nestlé'], ['ROG.SW', 'Roche'],
    ['NOVN.SW', 'Novartis'], ['ENEL.MI', 'Enel'],
  ],
  etf: [
    ['VWCE.DE', 'Vanguard FTSE All-World (Acc)'], ['IWDA.AS', 'iShares Core MSCI World'],
    ['EUNL.DE', 'iShares Core MSCI World (Xetra)'], ['SXR8.DE', 'iShares Core S&P 500 (Acc)'],
    ['CSPX.L', 'iShares Core S&P 500 (Londres)'], ['VUSA.AS', 'Vanguard S&P 500'],
    ['IS3N.DE', 'iShares Core MSCI Emerging Markets IMI'], ['EQQQ.DE', 'Invesco NASDAQ-100'],
    ['CNDX.L', 'iShares NASDAQ 100'],
    ['SPY', 'SPDR S&P 500'], ['VOO', 'Vanguard S&P 500 (EE. UU.)'], ['IVV', 'iShares Core S&P 500 (EE. UU.)'],
    ['QQQ', 'Invesco QQQ (NASDAQ-100)'], ['VTI', 'Vanguard Total Stock Market'],
    ['VT', 'Vanguard Total World Stock'], ['VEA', 'Vanguard FTSE Developed Markets'],
    ['VWO', 'Vanguard FTSE Emerging Markets'], ['SCHD', 'Schwab US Dividend Equity'],
    ['BND', 'Vanguard Total Bond Market'], ['GLD', 'SPDR Gold Shares'], ['IAU', 'iShares Gold Trust'],
    ['ARKK', 'ARK Innovation'], ['XLK', 'Technology Select Sector SPDR'],
  ],
  // Respaldo sin conexión: con conexión se usa la lista de CoinGecko (top 250 con logos)
  crypto: [
    ['BTC', 'Bitcoin', 'bitcoin'], ['ETH', 'Ethereum', 'ethereum'], ['XRP', 'XRP', 'ripple'],
    ['BNB', 'BNB', 'binancecoin'], ['SOL', 'Solana', 'solana'], ['USDT', 'Tether', 'tether'],
    ['USDC', 'USDC', 'usd-coin'], ['DOGE', 'Dogecoin', 'dogecoin'], ['ADA', 'Cardano', 'cardano'],
    ['TRX', 'TRON', 'tron'], ['LINK', 'Chainlink', 'chainlink'], ['AVAX', 'Avalanche', 'avalanche-2'],
    ['XLM', 'Stellar', 'stellar'], ['DOT', 'Polkadot', 'polkadot'], ['LTC', 'Litecoin', 'litecoin'],
    ['BCH', 'Bitcoin Cash', 'bitcoin-cash'], ['SHIB', 'Shiba Inu', 'shiba-inu'],
    ['TON', 'Toncoin', 'the-open-network'], ['SUI', 'Sui', 'sui'], ['PEPE', 'Pepe', 'pepe'],
    ['UNI', 'Uniswap', 'uniswap'], ['NEAR', 'NEAR Protocol', 'near'], ['ATOM', 'Cosmos', 'cosmos'],
    ['XMR', 'Monero', 'monero'], ['ETC', 'Ethereum Classic', 'ethereum-classic'],
    ['POL', 'Polygon', 'polygon-ecosystem-token'],
  ],
};
