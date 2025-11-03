// Dependencies
import { Client as DiscordClient, GatewayIntentBits, EmbedBuilder } from 'discord.js';
import { Client as XRPLClient } from 'xrpl';
import fetch from 'node-fetch';

// ===== Config =====
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = '1434861004893720596';
const MY_ISSUER = 'rD9LCHKnsWYRXrvtrUywKiiownzMRxT8bn';
const MY_TAXON = 108;

// ===== Discord Setup =====
const bot = new DiscordClient({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
});
bot.once('clientReady', () => {
  console.log(`Discord bot logged in as ${bot.user.tag}`);
});
bot.login(DISCORD_TOKEN);

// ===== XRPL Setup =====
const xrplClient = new XRPLClient('wss://s1.ripple.com/');
await xrplClient.connect();
console.log('Connected to XRPL');

await xrplClient.request({
  command: 'subscribe',
  streams: ['transactions'],
});

// ===== Helpers =====
function fixIPFS(url) {
  if (!url) return null;
  return url.startsWith('ipfs://')
    ? url.replace('ipfs://', 'https://ipfs.io/ipfs/')
    : url;
}

async function postToDiscord(title, description, imageUrl, link) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setDescription(description)
    .setImage(fixIPFS(imageUrl))
    .setURL(link);

  const channel = bot.channels.cache.get(CHANNEL_ID);
  if (channel) {
    channel.send({ embeds: [embed] });
  }
}

// ===== Handle NFT Transactions =====
xrplClient.on('transaction', async (txData) => {
  if (!txData.transaction) return;
  const tx = txData.transaction;
  const txType = tx.TransactionType;

  if (
    (txType === 'NFTokenMint' || txType === 'NFTokenAcceptOffer') &&
    tx.Account === MY_ISSUER &&
    tx.NFTokenTaxon === MY_TAXON
  ) {
    try {
      const metadataUri = tx.URI
        ? Buffer.from(tx.URI, 'hex').toString('utf8')
        : null;

      let imageUrl = null;
      if (metadataUri) {
        try {
          const metadata = await fetch(metadataUri).then((r) => r.json());
          imageUrl = metadata.image;
        } catch {}
      }

      const title = txType === 'NFTokenMint' ? 'NFT Minted' : 'NFT Sold';
      let description = `Account: ${tx.Account}\nToken ID: ${
        tx.NFTokenID || tx.NFTokenIDSold || 'N/A'
      }`;

      if (txType === 'NFTokenAcceptOffer' && tx.TakerGets) {
        let price = tx.TakerGets;
        if (typeof price === 'string') {
          price = parseInt(price) / 1_000_000 + ' XRP';
        } else if (price.value) {
          price = `${price.value} ${price.currency}`;
        }
        description += `\nSale Price: ${price}`;
      }

      const link = metadataUri || '';
      await postToDiscord(title, description, imageUrl, link);
    } catch (err) {
      console.error('Error handling NFT transaction:', err);
    }
  }
});
