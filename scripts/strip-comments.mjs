import {createScanner,LanguageVariant,SyntaxKind} from 'typescript/ast';

// Legal, licence, SPDX, and third-party attribution comments that must survive
// comment stripping in published output.
const PRESERVED_COMMENT=/^\/\*!|@license\b|@preserve\b|\blicen[cs]e\b|\bcopyright\b|\bspdx-license-identifier\b|\(c\)\s*\d{4}|©|\bpublic domain\b|\battribution\b/i;

// Keywords that introduce an expression or end a restricted statement so a
// following `/` starts a RegExp literal rather than division (unless accessed
// as a property name after `.` or `?.`).
const REGEX_AFTER_KEYWORDS=new Set([
  SyntaxKind.AwaitKeyword,
  SyntaxKind.BreakKeyword,
  SyntaxKind.CaseKeyword,
  SyntaxKind.ContinueKeyword,
  SyntaxKind.DebuggerKeyword,
  SyntaxKind.DefaultKeyword,
  SyntaxKind.DeleteKeyword,
  SyntaxKind.DoKeyword,
  SyntaxKind.ElseKeyword,
  SyntaxKind.ExportKeyword,
  SyntaxKind.InKeyword,
  SyntaxKind.InstanceOfKeyword,
  SyntaxKind.NewKeyword,
  SyntaxKind.OfKeyword,
  SyntaxKind.ReturnKeyword,
  SyntaxKind.ThrowKeyword,
  SyntaxKind.TypeOfKeyword,
  SyntaxKind.VoidKeyword,
  SyntaxKind.YieldKeyword
]);

// Punctuators that expect an expression next, so `/` starts a RegExp literal.
const REGEX_AFTER_PUNCT=new Set([
  SyntaxKind.OpenParenToken,
  SyntaxKind.OpenBracketToken,
  SyntaxKind.OpenBraceToken,
  SyntaxKind.CommaToken,
  SyntaxKind.SemicolonToken,
  SyntaxKind.ColonToken,
  SyntaxKind.QuestionToken,
  SyntaxKind.EqualsGreaterThanToken,
  SyntaxKind.DotDotDotToken,
  SyntaxKind.TildeToken,
  SyntaxKind.ExclamationToken,
  SyntaxKind.EqualsToken,
  SyntaxKind.PlusEqualsToken,
  SyntaxKind.MinusEqualsToken,
  SyntaxKind.AsteriskEqualsToken,
  SyntaxKind.AsteriskAsteriskEqualsToken,
  SyntaxKind.SlashEqualsToken,
  SyntaxKind.PercentEqualsToken,
  SyntaxKind.LessThanLessThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken,
  SyntaxKind.AmpersandEqualsToken,
  SyntaxKind.BarEqualsToken,
  SyntaxKind.CaretEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.AsteriskAsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  SyntaxKind.LessThanToken,
  SyntaxKind.LessThanEqualsToken,
  SyntaxKind.GreaterThanToken,
  SyntaxKind.GreaterThanEqualsToken,
  SyntaxKind.EqualsEqualsToken,
  SyntaxKind.ExclamationEqualsToken,
  SyntaxKind.EqualsEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsEqualsToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.BarToken,
  SyntaxKind.CaretToken,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.QuestionQuestionToken
]);

// Keywords whose `(...)` header precedes a statement, so `/` after `)` starts
// a RegExp literal rather than division.
const STATEMENT_HEADER_KEYWORDS=new Set([
  SyntaxKind.IfKeyword,
  SyntaxKind.WhileKeyword,
  SyntaxKind.ForKeyword,
  SyntaxKind.WithKeyword
]);

// Tokens immediately before `{` that always open a statement block rather than
// an object literal expression.
const BLOCK_BEFORE_BRACE=new Set([
  SyntaxKind.SemicolonToken,
  SyntaxKind.OpenBraceToken,
  SyntaxKind.CloseBraceToken,
  SyntaxKind.CloseParenToken,
  SyntaxKind.EqualsGreaterThanToken,
  SyntaxKind.ElseKeyword,
  SyntaxKind.DoKeyword,
  SyntaxKind.TryKeyword,
  SyntaxKind.CatchKeyword,
  SyntaxKind.FinallyKeyword
]);

// Tokens that begin an expression context where `function` or `class` is an
// expression (so its closing `}` may be followed by division, not a RegExp).
const STATEMENT_BOUNDARIES=new Set([
  SyntaxKind.SemicolonToken,
  SyntaxKind.OpenBraceToken,
  SyntaxKind.ExportKeyword,
  SyntaxKind.DefaultKeyword
]);

const CONTIGUOUS_LINE_GAP=/^(?:\r\n|\r|\n|\u2028|\u2029)[ \t]*$/;
const LINE_BREAK_PATTERN=/\r\n|\r|\n|\u2028|\u2029/g;

function countLineBreaks(text,start=0,end=text.length){
  let breaks=0;
  for(let i=start;i<end;i++){
    const code=text.charCodeAt(i);
    if(code===10||code===0x2028||code===0x2029)breaks++;
    else if(code===13){
      breaks++;
      if(i+1<end&&text.charCodeAt(i+1)===10)i++;
    }
  }
  return breaks;
}

function isLineBreakChar(char){
  return char==='\n'||char==='\r'||char==='\u2028'||char==='\u2029';
}

function isWhitespaceChar(char){
  return char===''||/\s/.test(char);
}

function trimTrailingHorizontalSpace(text){
  let end=text.length;
  while(end>0&&(text[end-1]===' '||text[end-1]==='\t'))end--;
  return text.slice(0,end);
}

export function isPreservedComment(text){
  return PRESERVED_COMMENT.test(text);
}

// Scan JavaScript source with TypeScript's lexical scanner while tracking the
// minimal syntactic context needed to disambiguate RegExp literals (`/` vs
// division) and nested template expressions (`}` resuming a template literal).
export function scanJavaScript(source,label='<source>'){
  const scanner=createScanner(false,LanguageVariant.Standard,source);
  const tokens=[];
  const comments=[];
  // Paren frames track `if/while/for/with (...)` headers, ternary depth inside
  // the parens, and any pending function/class-expression body waiting for `{`.
  const parenStack=[];
  // Brace frames track whether `{` opened a `'block'`, an `'expr'` (object /
  // function-expression / class-expression), or a `'template'` (`${...}`),
  // plus ternary depth in that frame so `:` separates `a ? b : {` from `case: {`.
  const braceStack=[];

  let line=1;
  let prev=null;
  let expectRegex=true;
  let prevExprPosition=true;
  let pendingExprBody=false;
  let ternaryDepth=0;

  while(true){
    let kind=scanner.scan();
    if(kind===SyntaxKind.EndOfFile)break;

    // A `}` closing a `${...}` expression resumes scanning the enclosing
    // template literal as TemplateMiddle or TemplateTail.
    if(kind===SyntaxKind.CloseBraceToken&&braceStack.length>0&&braceStack[braceStack.length-1].kind==='template'){
      const closed=braceStack.pop();
      ternaryDepth=closed.ternaryDepth;
      kind=scanner.reScanTemplateToken(true);
    }

    // Disambiguate `/` and `/=` as RegExp literals when in expression-start
    // position.
    if((kind===SyntaxKind.SlashToken||kind===SyntaxKind.SlashEqualsToken)&&expectRegex){
      kind=scanner.reScanSlashToken();
      if(scanner.isUnterminated()){
        throw Error(`Unterminated regular expression in ${label} at line ${line}`);
      }
    }

    const pos=scanner.getTokenStart();
    const end=scanner.getTokenEnd();
    if(end<=pos){
      throw Error(`Scanner stalled on ${SyntaxKind[kind]} in ${label} at line ${line}`);
    }
    const text=source.slice(pos,end);
    const tokenLine=line;
    line+=countLineBreaks(source,pos,end);

    if(kind===SyntaxKind.WhitespaceTrivia||kind===SyntaxKind.NewLineTrivia)continue;
    if(kind===SyntaxKind.SingleLineCommentTrivia||kind===SyntaxKind.MultiLineCommentTrivia){
      comments.push({kind,pos,end,text,line:tokenLine});
      continue;
    }
    if(kind===SyntaxKind.ShebangTrivia){
      tokens.push({kind,text,line:tokenLine});
      continue;
    }
    if(scanner.isUnterminated()){
      throw Error(`Unterminated ${SyntaxKind[kind]} in ${label} at line ${tokenLine}`);
    }

    const isPropertyName=prev!==null&&(prev.kind===SyntaxKind.DotToken||prev.kind===SyntaxKind.QuestionDotToken);
    let wasTernaryColon=false;
    tokens.push({kind,text,line:tokenLine});

    if(kind===SyntaxKind.TemplateHead||kind===SyntaxKind.TemplateMiddle){
      braceStack.push({kind:'template',ternaryDepth});
      ternaryDepth=0;
      expectRegex=true;
      prevExprPosition=true;
    }else if(kind===SyntaxKind.TemplateTail||kind===SyntaxKind.NoSubstitutionTemplateLiteral){
      expectRegex=false;
      prevExprPosition=false;
    }else if(kind===SyntaxKind.OpenParenToken){
      const isHeader=prev!==null&&!prev.isPropertyName&&STATEMENT_HEADER_KEYWORDS.has(prev.kind);
      parenStack.push({isHeader,pendingExprBody,ternaryDepth});
      pendingExprBody=false;
      ternaryDepth=0;
      expectRegex=true;
      prevExprPosition=true;
    }else if(kind===SyntaxKind.CloseParenToken){
      const closed=parenStack.pop();
      if(closed){
        pendingExprBody=closed.pendingExprBody;
        ternaryDepth=closed.ternaryDepth;
      }
      expectRegex=Boolean(closed?.isHeader);
      prevExprPosition=false;
    }else if(kind===SyntaxKind.OpenBraceToken){
      const enclosing=braceStack[braceStack.length-1]?.kind;
      let braceKind;
      if(pendingExprBody){
        braceKind='expr';
        pendingExprBody=false;
      }else if(prev===null||BLOCK_BEFORE_BRACE.has(prev.kind)){
        braceKind='block';
      }else if(prev.kind===SyntaxKind.ColonToken){
        // `a ? b : {` and `{ k: {` open object literals; `case x: {` and
        // `label: {` inside a block open statement blocks.
        braceKind=prev.wasTernaryColon||enclosing==='expr'?'expr':'block';
      }else if(REGEX_AFTER_PUNCT.has(prev.kind)||(!prev.isPropertyName&&REGEX_AFTER_KEYWORDS.has(prev.kind))){
        braceKind='expr';
      }else{
        braceKind='block';
      }
      braceStack.push({kind:braceKind,ternaryDepth});
      ternaryDepth=0;
      expectRegex=true;
      prevExprPosition=braceKind==='expr';
    }else if(kind===SyntaxKind.CloseBraceToken){
      const closed=braceStack.pop();
      if(closed)ternaryDepth=closed.ternaryDepth;
      expectRegex=closed?.kind!=='expr';
      prevExprPosition=false;
    }else if(kind===SyntaxKind.AsyncKeyword&&!isPropertyName){
      // `const f = async function() {}` keeps the prior expression position
      // so the upcoming `function` is still recognized as a FunctionExpression.
      expectRegex=false;
    }else if((kind===SyntaxKind.FunctionKeyword||kind===SyntaxKind.ClassKeyword)&&!isPropertyName){
      pendingExprBody=prevExprPosition&&prev!==null&&!STATEMENT_BOUNDARIES.has(prev.kind);
      expectRegex=false;
      prevExprPosition=false;
    }else if(kind===SyntaxKind.QuestionToken){
      ternaryDepth++;
      pendingExprBody=false;
      expectRegex=true;
      prevExprPosition=true;
    }else if(kind===SyntaxKind.ColonToken){
      wasTernaryColon=ternaryDepth>0;
      if(ternaryDepth>0)ternaryDepth--;
      pendingExprBody=false;
      expectRegex=true;
      prevExprPosition=true;
    }else if(REGEX_AFTER_PUNCT.has(kind)){
      if(kind!==SyntaxKind.AsteriskToken)pendingExprBody=false;
      expectRegex=true;
      prevExprPosition=!STATEMENT_BOUNDARIES.has(kind);
    }else if(!isPropertyName&&REGEX_AFTER_KEYWORDS.has(kind)){
      if(kind===SyntaxKind.OfKeyword){
        const inHeader=parenStack.length>0&&parenStack[parenStack.length-1].isHeader;
        expectRegex=inHeader;
        prevExprPosition=inHeader;
      }else{
        expectRegex=true;
        prevExprPosition=!STATEMENT_BOUNDARIES.has(kind);
      }
    }else{
      expectRegex=false;
      prevExprPosition=false;
    }

    prev={kind,isPropertyName,wasTernaryColon};
  }

  return {tokens,comments,lines:line};
}

// Mark preserved comments, keeping whole contiguous `//` attribution blocks
// together whenever any line in the block matches the preservation predicate.
function keptCommentIndexes(source,comments,preserve){
  const kept=new Set();
  for(let i=0;i<comments.length;i++){
    const comment=comments[i];
    if(comment.kind===SyntaxKind.MultiLineCommentTrivia){
      if(preserve(comment.text))kept.add(i);
      continue;
    }
    let end=i;
    while(end+1<comments.length&&
      comments[end+1].kind===SyntaxKind.SingleLineCommentTrivia&&
      CONTIGUOUS_LINE_GAP.test(source.slice(comments[end].end,comments[end+1].pos))){
      end++;
    }
    let keepBlock=false;
    for(let j=i;j<=end;j++){
      if(preserve(comments[j].text)){keepBlock=true;break;}
    }
    if(keepBlock){
      for(let j=i;j<=end;j++)kept.add(j);
    }
    i=end;
  }
  return kept;
}

// Verify that comment removal changed zero tokens and shifted zero line numbers.
export function verifyTokenParity(before,after,label='<source>'){
  if(before.lines!==after.lines){
    throw Error(`Line count changed in ${label}: ${before.lines} -> ${after.lines}`);
  }
  const shared=Math.min(before.tokens.length,after.tokens.length);
  for(let i=0;i<shared;i++){
    const a=before.tokens[i],b=after.tokens[i];
    if(a.kind!==b.kind||a.text!==b.text||a.line!==b.line){
      throw Error(
        `Token mismatch in ${label} at token ${i}: ` +
        `${SyntaxKind[a.kind]} ${JSON.stringify(a.text)} (L${a.line}) -> ` +
        `${SyntaxKind[b.kind]} ${JSON.stringify(b.text)} (L${b.line})`
      );
    }
  }
  if(before.tokens.length!==after.tokens.length){
    throw Error(`Token count changed in ${label}: ${before.tokens.length} -> ${after.tokens.length}`);
  }
}

// Strip non-preserved comments from JavaScript source while keeping line
// numbers identical, then re-scan and verify exact token parity.
export function stripComments(source,{label='<source>',preserve=isPreservedComment}={}){
  const before=scanJavaScript(source,label);
  if(before.comments.length===0)return source;

  const kept=keptCommentIndexes(source,before.comments,preserve);
  const parts=[];
  let cursor=0;

  for(let i=0;i<before.comments.length;i++){
    if(kept.has(i))continue;
    const {kind,pos,end,text}=before.comments[i];
    let gap=source.slice(cursor,pos);

    if(kind===SyntaxKind.SingleLineCommentTrivia){
      parts.push(trimTrailingHorizontalSpace(gap));
    }else{
      const breaks=text.match(LINE_BREAK_PATTERN)?.length??0;
      if(breaks>0){
        const trimmed=trimTrailingHorizontalSpace(gap);
        const startsLine=trimmed.length===0||isLineBreakChar(trimmed[trimmed.length-1]);
        parts.push(startsLine?trimmed:gap,'\n'.repeat(breaks));
      }else{
        const beforeChar=pos>0?source[pos-1]:'';
        const afterChar=end<source.length?source[end]:'';
        if(afterChar===''||isLineBreakChar(afterChar)){
          parts.push(trimTrailingHorizontalSpace(gap));
        }else if(!isWhitespaceChar(beforeChar)&&!isWhitespaceChar(afterChar)){
          // Keep one space when a single-line block comment was the only
          // separator between adjacent tokens (e.g. `return/*c*/1` or `+/*c*/+`).
          parts.push(gap,' ');
        }else{
          parts.push(gap);
        }
      }
    }
    cursor=end;
  }

  if(cursor===0)return source;
  parts.push(source.slice(cursor));
  const output=parts.join('');
  const after=scanJavaScript(output,label);
  verifyTokenParity(before,after,label);
  return output;
}
