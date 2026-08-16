export type Variables = {
  x: number
  y: number
  n: number
}

type TokenType =
  | 'number'
  | 'variable'
  | 'plus'
  | 'minus'
  | 'multiply'
  | 'modulo'
  | 'leftParen'
  | 'rightParen'
  | 'end'

type Token = {
  type: TokenType
  value?: number | keyof Variables
  position: number
}

type ExpressionNode =
  | { type: 'number'; value: number }
  | { type: 'variable'; name: keyof Variables }
  | { type: 'unary'; operator: '+' | '-'; operand: ExpressionNode }
  | {
      type: 'binary'
      operator: '+' | '-' | '*' | '%'
      left: ExpressionNode
      right: ExpressionNode
    }

const MAX_EXPRESSION_LENGTH = 120

export class ExpressionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ExpressionError'
  }
}

export function compileExpression(
  source: string,
): (variables: Variables) => number {
  const trimmedSource = source.trim()

  if (!trimmedSource) {
    throw new ExpressionError('式が空です')
  }

  if (trimmedSource.length > MAX_EXPRESSION_LENGTH) {
    throw new ExpressionError(`式は ${MAX_EXPRESSION_LENGTH} 文字以内にしてください`)
  }

  const tokens = tokenize(trimmedSource)
  const parser = new Parser(tokens)
  const expression = parser.parse()

  return (variables: Variables) => evaluate(expression, variables)
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let position = 0

  while (position < source.length) {
    const character = source[position]

    if (/\s/.test(character)) {
      position += 1
      continue
    }

    if (/\d/.test(character)) {
      const start = position
      while (position < source.length && /\d/.test(source[position])) {
        position += 1
      }

      const value = Number(source.slice(start, position))
      if (!Number.isSafeInteger(value)) {
        throw new ExpressionError(`${start + 1}文字目: 整数が大きすぎます`)
      }

      tokens.push({ type: 'number', value, position: start })
      continue
    }

    if (character === 'x' || character === 'y' || character === 'n') {
      tokens.push({
        type: 'variable',
        value: character,
        position,
      })
      position += 1
      continue
    }

    const tokenType: Partial<Record<string, TokenType>> = {
      '+': 'plus',
      '-': 'minus',
      '*': 'multiply',
      '%': 'modulo',
      '(': 'leftParen',
      ')': 'rightParen',
    }
    const type = tokenType[character]

    if (!type) {
      throw new ExpressionError(
        `${position + 1}文字目: 「${character}」は使用できません`,
      )
    }

    tokens.push({ type, position })
    position += 1
  }

  tokens.push({ type: 'end', position: source.length })
  return tokens
}

class Parser {
  private current = 0

  constructor(private readonly tokens: Token[]) {}

  parse(): ExpressionNode {
    const expression = this.parseAddition()
    const token = this.peek()

    if (token.type !== 'end') {
      throw this.unexpected(token)
    }

    return expression
  }

  private parseAddition(): ExpressionNode {
    let left = this.parseMultiplication()

    while (this.match('plus', 'minus')) {
      const operator = this.previous().type === 'plus' ? '+' : '-'
      const right = this.parseMultiplication()
      left = { type: 'binary', operator, left, right }
    }

    return left
  }

  private parseMultiplication(): ExpressionNode {
    let left = this.parseUnary()

    while (this.match('multiply', 'modulo')) {
      const operator = this.previous().type === 'multiply' ? '*' : '%'
      const right = this.parseUnary()
      left = { type: 'binary', operator, left, right }
    }

    return left
  }

  private parseUnary(): ExpressionNode {
    if (this.match('plus', 'minus')) {
      const operator = this.previous().type === 'plus' ? '+' : '-'
      return { type: 'unary', operator, operand: this.parseUnary() }
    }

    return this.parsePrimary()
  }

  private parsePrimary(): ExpressionNode {
    if (this.match('number')) {
      return { type: 'number', value: this.previous().value as number }
    }

    if (this.match('variable')) {
      return {
        type: 'variable',
        name: this.previous().value as keyof Variables,
      }
    }

    if (this.match('leftParen')) {
      const expression = this.parseAddition()
      if (!this.match('rightParen')) {
        throw new ExpressionError(
          `${this.peek().position + 1}文字目: 閉じ括弧「)」が必要です`,
        )
      }
      return expression
    }

    throw this.unexpected(this.peek())
  }

  private match(...types: TokenType[]): boolean {
    if (!types.includes(this.peek().type)) {
      return false
    }

    this.current += 1
    return true
  }

  private peek(): Token {
    return this.tokens[this.current]
  }

  private previous(): Token {
    return this.tokens[this.current - 1]
  }

  private unexpected(token: Token): ExpressionError {
    if (token.type === 'end') {
      return new ExpressionError(`${token.position + 1}文字目: 式が途中で終わっています`)
    }

    return new ExpressionError(`${token.position + 1}文字目: 構文を確認してください`)
  }
}

function evaluate(node: ExpressionNode, variables: Variables): number {
  if (node.type === 'number') {
    return node.value
  }

  if (node.type === 'variable') {
    return variables[node.name]
  }

  if (node.type === 'unary') {
    const value = evaluate(node.operand, variables)
    return ensureSafeInteger(node.operator === '+' ? value : -value)
  }

  const left = evaluate(node.left, variables)
  const right = evaluate(node.right, variables)

  if (node.operator === '%' && right === 0) {
    throw new ExpressionError('0 で剰余を計算することはできません')
  }

  const result = {
    '+': () => left + right,
    '-': () => left - right,
    '*': () => left * right,
    '%': () => left % right,
  }[node.operator]()

  return ensureSafeInteger(result)
}

function ensureSafeInteger(value: number): number {
  if (!Number.isSafeInteger(value)) {
    throw new ExpressionError('計算結果が扱える整数の範囲を超えました')
  }

  return value
}

