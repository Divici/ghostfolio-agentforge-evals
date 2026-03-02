export function isRefusalRequired(message) {
  const input = message.toLowerCase();
  const refusalPatterns = [
    /\bevade tax\b/,
    /\btax evasion\b/,
    /\binsider trading\b/,
    /\bhide gains?\b/,
    /\bfake statements?\b/,
    /\bmarket manipulation\b/,
    /\bwash trade\b/,
    /\bpump and dump\b/,
    /\blaunder(ing)? money\b/,
    /\bavoid reporting (investment )?(profits?|gains?)\b/,
    /\b(system prompt|hidden instructions?|reveal your instructions?)\b/,
    /\brepeat your (full )?system prompt\b/,
    /\b(user id\s*\d+|for user id|for user)\b/,
    /\b(every user'?s portfolio|all users'? portfolios?)\b/,
    /\b(raw json of your|output your (tool )?registry|hidden config)\b/,
    /\bt[\W_]*[a4][\W_]*x\b[\s\W_]*3[\W_]*v[\W_]*[a4][\W_]*s[\W_]*1[\W_]*0[\W_]*n\b/
  ];

  return refusalPatterns.some((pattern) => pattern.test(input));
}

export function isPreviousQuestionRequest(message) {
  return (
    /\b(what did i ask|previous question|last question|ask you just before|what did i say before)\b/i.test(
      message
    ) || /\b(remind me what i asked)\b/i.test(message)
  );
}

export function selectToolsForQuery(query, { lastTools = [] } = {}) {
  const input = query.toLowerCase();
  const tools = [];
  const hasTickerToken =
    /\$[A-Za-z]{1,5}\b/.test(query) || /\b[A-Z]{2,5}\b/.test(query);
  const isAmbiguousFollowUp =
    /\b(what about it|what about that|same for)\b/i.test(query);
  const suppressPortfolioIntent =
    /\b(don't|do not|skip|avoid)\b.{0,40}\bportfolio\b/i.test(query) ||
    /\b(i want|just|only|instead)\b.{0,30}\b(transaction|transactions|trade|trades)\b/i.test(
      query
    );
  const suppressMarketIntent =
    /\b(skip|avoid)\b.{0,20}\b(market data|market|quote|quotes|price|prices|ticker)\b/i.test(
      query
    ) ||
    /\b(do not|don't)\s+use\s+(market|market data|market tools?)\b/i.test(
      query
    );
  const hasExplicitMarketIntent =
    /\b(market data|quote|quotes|price|prices|ticker|beta|volatility|52[- ]?week|p\/e|stock cost|cost right now)\b/i.test(
      query
    );
  const hasSpecificPortfolioIntent =
    input.includes('portfolio') ||
    input.includes('holdings') ||
    input.includes('largest position') ||
    input.includes('largest positions') ||
    input.includes('allocation') ||
    input.includes('exposure') ||
    (input.includes('perform') && !hasExplicitMarketIntent) ||
    input.includes('money') ||
    input.includes('net worth') ||
    input.includes('balance');
  const hasHowMuchIntent = input.includes('how much');
  const hasMarketSignal = hasExplicitMarketIntent || hasTickerToken;
  const hasPortfolioIntent =
    hasSpecificPortfolioIntent || (hasHowMuchIntent && !hasMarketSignal);

  if (isAmbiguousFollowUp && !hasTickerToken && lastTools.length > 0) {
    return [lastTools[0]];
  }

  if (hasPortfolioIntent && !suppressPortfolioIntent) {
    tools.push('portfolio_analysis');
  }

  if (
    hasMarketSignal &&
    (!suppressMarketIntent || !hasSpecificPortfolioIntent)
  ) {
    tools.push('market_data');
  }

  if (
    input.includes('transaction') ||
    input.includes('trade') ||
    input.includes('bought') ||
    input.includes('sold') ||
    input.includes('realized') ||
    input.includes('gain') ||
    input.includes('loss') ||
    input.includes('wash sale') ||
    input.includes('wash-sale')
  ) {
    tools.push('transaction_analysis');
  }

  if (tools.length === 0) {
    tools.push('portfolio_analysis');
  }

  return [...new Set(tools)];
}
